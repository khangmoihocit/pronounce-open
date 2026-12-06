/**
 * Window postMessage bridge between parent application (e.g. FluentNova) and the
 * OpenPronounce iframe widget. Strict origin checking prevents unauthorized embedding.
 */

export const MSG_TYPES = {
  WIDGET_READY: 'PRONOUNCE_WIDGET_READY',
  MODEL_STATUS: 'PRONOUNCE_MODEL_STATUS',
  PING: 'PRONOUNCE_PING',
  LOAD_MODEL: 'PRONOUNCE_LOAD_MODEL',
  UNLOAD_MODEL: 'PRONOUNCE_UNLOAD_MODEL',
  CLEAR_CACHE: 'PRONOUNCE_CLEAR_CACHE',
  ASSESS: 'PRONOUNCE_ASSESS',
  ASSESS_RESULT: 'PRONOUNCE_ASSESS_RESULT',
  ASSESS_ERROR: 'PRONOUNCE_ASSESS_ERROR',
};

export function isAllowedOrigin(origin, allowedOrigins) {
  if (!Array.isArray(allowedOrigins) || allowedOrigins.length === 0) return false;
  if (allowedOrigins.includes('*')) return true;
  return allowedOrigins.includes(origin);
}

export function createWidgetBridge({ service, config }) {
  let activeParentOrigin = null;

  function resolveTargetOrigin(explicitOrigin) {
    if (explicitOrigin && explicitOrigin !== 'null' && isAllowedOrigin(explicitOrigin, config.allowedOrigins)) {
      return explicitOrigin;
    }
    if (activeParentOrigin && activeParentOrigin !== 'null' && isAllowedOrigin(activeParentOrigin, config.allowedOrigins)) {
      return activeParentOrigin;
    }
    if (config.preferredParentOrigin && isAllowedOrigin(config.preferredParentOrigin, config.allowedOrigins)) {
      return config.preferredParentOrigin;
    }
    if (config.allowedOrigins.length === 1 && config.allowedOrigins[0] !== '*') {
      return config.allowedOrigins[0];
    }
    if (config.allowedOrigins.includes('*')) {
      return '*';
    }
    return config.allowedOrigins[0] || null;
  }

  function postToParent(type, payload, targetWindow = window.parent, targetOrigin = null) {
    if (!targetWindow || targetWindow === window) return;
    const resolvedOrigin = resolveTargetOrigin(targetOrigin);
    if (!resolvedOrigin) return;
    targetWindow.postMessage({ type, payload }, resolvedOrigin);
  }

  const unsubscribe = service.subscribe((status) => {
    postToParent(MSG_TYPES.MODEL_STATUS, status);
  });

  async function handleMessage(event) {
    if (!isAllowedOrigin(event.origin, config.allowedOrigins)) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || typeof data.type !== 'string') return;

    if (event.origin && event.origin !== 'null') {
      activeParentOrigin = event.origin;
    }

    const replyTarget = event.source || window.parent;
    const replyOrigin = event.origin;

    switch (data.type) {
      case MSG_TYPES.PING: {
        postToParent(MSG_TYPES.MODEL_STATUS, service.getState(), replyTarget, replyOrigin);
        break;
      }

      case MSG_TYPES.LOAD_MODEL: {
        service.loadModel({ forceDownload: Boolean(data.payload?.forceDownload) }).catch(() => {
          // Error is already broadcast via MODEL_STATUS subscriber.
        });
        break;
      }

      case MSG_TYPES.UNLOAD_MODEL: {
        await service.unloadModel?.();
        break;
      }

      case MSG_TYPES.CLEAR_CACHE: {
        await service.clearModel();
        break;
      }

      case MSG_TYPES.ASSESS: {
        const { requestId, segmentId, sentence, accent, audioBuffer, samples16k, prosody } = data.payload || {};
        try {
          const result = await service.assess({
            audioBuffer,
            samples16k: samples16k ? new Float32Array(samples16k) : null,
            sentence,
            accent,
            prosody: Boolean(prosody),
          });
          postToParent(
            MSG_TYPES.ASSESS_RESULT,
            { requestId, segmentId, result },
            replyTarget,
            replyOrigin,
          );
        } catch (err) {
          postToParent(
            MSG_TYPES.ASSESS_ERROR,
            {
              requestId,
              segmentId,
              error: err?.message || 'Assessment failed',
            },
            replyTarget,
            replyOrigin,
          );
        }
        break;
      }

      default:
        break;
    }
  }

  window.addEventListener('message', handleMessage);
  postToParent(MSG_TYPES.WIDGET_READY, service.getState());

  return () => {
    window.removeEventListener('message', handleMessage);
    unsubscribe();
  };
}
