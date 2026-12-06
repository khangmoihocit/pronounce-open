/**
 * Manages ONNX Runtime Web initialization, model caching/loading lifecycle,
 * and English read-speech pronunciation assessment.
 */

import { createAssessor, decodeToMono16k } from '../engine/index.js';
import {
  clearCachedModel,
  downloadAndCacheModel,
  getCachedModelBytes,
  isModelCached,
} from './modelCache.js';

export const MODEL_STATUS = {
  IDLE: 'idle',
  CACHED: 'cached',
  DOWNLOADING: 'downloading',
  INITIALIZING: 'initializing',
  READY: 'ready',
  ERROR: 'error',
};

function roundScore(value) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 10) / 10 : null;
}

export function serializeAssessmentResult(rawResult, { sentence, accent = 'us', durationSeconds, decodeMs, totalMs }) {
  const scores = rawResult?.scores ?? {};
  const differences = rawResult?.differences ?? {};
  const words = Array.isArray(differences.words) ? differences.words : [];

  return {
    sentence,
    accent: rawResult?.accent || accent,
    score: rawResult?.score !== null && rawResult?.score !== undefined ? Math.round(rawResult.score) : null,
    exactScore: roundScore(rawResult?.score),
    scores: {
      total: roundScore(scores.total),
      accuracy: roundScore(scores.accuracy),
      fluency: roundScore(scores.fluency),
      prosodic: roundScore(scores.prosodic),
    },
    reliable: Boolean(rawResult?.reliable),
    reasons: Array.isArray(rawResult?.reasons) ? rawResult.reasons : [],
    feedback: rawResult?.feedback || '',
    phonemeErrorRate: differences.phoneme_error_rate ?? null,
    wordsWithErrors: Array.isArray(differences.words_with_errors) ? differences.words_with_errors : [],
    words: words.map((w) => ({
      position: w.position,
      word: w.word,
      expected: w.expected || [],
      actual: w.actual || [],
      confidence: w.confidence ?? null,
      mispronounced: Boolean(w.mispronounced),
      missing: Boolean(w.missing),
      guessed: Boolean(w.guessed),
      start: w.start ?? null,
      end: w.end ?? null,
      phones: Array.isArray(w.phones)
        ? w.phones.map((p) => ({
            expected: p.expected,
            heard: p.heard,
            confidence: p.confidence,
          }))
        : [],
    })),
    extra: Array.isArray(differences.extra) ? differences.extra : [],
    audioQuality: rawResult?.audio_quality ?? null,
    timings: {
      durationSeconds: Math.round(durationSeconds * 100) / 100,
      decodeMs: Math.round(decodeMs),
      modelMs: Math.round(rawResult?.timings?.model_ms ?? 0),
      scoringMs: Math.round(rawResult?.timings?.scoring_ms ?? 0),
      totalMs: Math.round(totalMs),
    },
  };
}

export function createAssessorService(config) {
  let state = {
    status: MODEL_STATUS.IDLE,
    cached: false,
    progress: 0,
    loadedBytes: 0,
    totalBytes: 0,
    backend: null,
    threads: 1,
    error: null,
  };

  let assessor = null;
  let loadPromise = null;
  const listeners = new Set();

  function emit(patch = {}) {
    state = { ...state, ...patch };
    const snapshot = { ...state };
    listeners.forEach((listener) => listener(snapshot));
    return snapshot;
  }

  async function importOrt() {
    const moduleFile = config.useWebGpu ? 'ort.webgpu.min.mjs' : 'ort.wasm.min.mjs';
    const ortUrl = new URL(moduleFile, new URL(config.ortBaseUrl, window.location.href)).href;
    const ort = await import(/* @vite-ignore */ ortUrl);
    ort.env.wasm.wasmPaths = config.ortBaseUrl;
    ort.env.wasm.proxy = false;
    ort.env.wasm.numThreads = 1;
    return ort;
  }

  async function checkCache({ autoInitIfCached = false } = {}) {
    const cached = await isModelCached(config.modelUrl);
    if (cached && state.status === MODEL_STATUS.IDLE) {
      emit({ status: MODEL_STATUS.CACHED, cached: true, progress: 1, error: null });
      if (autoInitIfCached) {
        await loadModel({ fromCacheOnly: true }).catch(() => {});
      }
    } else if (!cached && state.status === MODEL_STATUS.CACHED) {
      emit({ status: MODEL_STATUS.IDLE, cached: false, progress: 0 });
    }
    return { ...state };
  }

  async function loadModel({ forceDownload = false, fromCacheOnly = false } = {}) {
    if (assessor && !forceDownload) {
      return emit({ status: MODEL_STATUS.READY, cached: true, progress: 1, error: null });
    }
    if (loadPromise) return loadPromise;

    loadPromise = (async () => {
      try {
        let modelBytes = forceDownload ? null : await getCachedModelBytes(config.modelUrl);

        if (!modelBytes) {
          if (fromCacheOnly) {
            return emit({ status: MODEL_STATUS.IDLE, cached: false, progress: 0, error: null });
          }
          emit({
            status: MODEL_STATUS.DOWNLOADING,
            cached: false,
            progress: 0,
            loadedBytes: 0,
            totalBytes: 0,
            error: null,
          });
          modelBytes = await downloadAndCacheModel(config.modelUrl, ({ loadedBytes, totalBytes, fraction }) => {
            emit({
              status: MODEL_STATUS.DOWNLOADING,
              loadedBytes,
              totalBytes,
              progress: fraction ?? 0,
            });
          });
        }

        emit({
          status: MODEL_STATUS.INITIALIZING,
          cached: true,
          progress: 1,
          error: null,
        });

        const ort = await importOrt();
        const providers = config.useWebGpu && navigator.gpu ? ['webgpu', 'wasm'] : ['wasm'];
        const created = await createAssessor({
          ort,
          modelBytes,
          dataUrl: config.dataUrl,
          executionProviders: providers,
        });
        modelBytes = null;
        assessor = created;

        return emit({
          status: MODEL_STATUS.READY,
          cached: true,
          progress: 1,
          backend: providers.join('+'),
          threads: ort.env.wasm.numThreads,
          error: null,
        });
      } catch (err) {
        assessor = null;
        emit({
          status: MODEL_STATUS.ERROR,
          error: err?.message || 'Không thể khởi tạo model OpenPronounce.',
        });
        throw err;
      } finally {
        loadPromise = null;
      }
    })();

    return loadPromise;
  }

  async function unloadModel() {
    const activeSession = assessor?.session;
    assessor = null;
    try {
      await activeSession?.release?.();
    } catch (err) {
      console.warn('[pronounce-widget] Unable to release ORT session cleanly:', err);
    }
    const cached = await isModelCached(config.modelUrl);
    return emit({
      status: cached ? MODEL_STATUS.CACHED : MODEL_STATUS.IDLE,
      cached,
      progress: cached ? 1 : 0,
      loadedBytes: 0,
      totalBytes: 0,
      backend: null,
      error: null,
    });
  }

  async function clearModel() {
    const activeSession = assessor?.session;
    assessor = null;
    try {
      await activeSession?.release?.();
    } catch (err) {
      console.warn('[pronounce-widget] Unable to release ORT session cleanly:', err);
    }
    await clearCachedModel(config.modelUrl);
    return emit({
      status: MODEL_STATUS.IDLE,
      cached: false,
      progress: 0,
      loadedBytes: 0,
      totalBytes: 0,
      backend: null,
      error: null,
    });
  }

  async function assess({ audioBuffer, samples16k, sentence, accent = 'us', prosody = false }) {
    const cleanSentence = String(sentence || '').trim();
    if (!cleanSentence) {
      throw new Error('Sentence text is required for read-speech assessment.');
    }
    const cleanAccent = String(accent || 'us').toLowerCase() === 'uk' ? 'uk' : 'us';
    if (!assessor) {
      await loadModel();
    }

    const t0 = performance.now();
    let samples = samples16k;
    let decodeMs = 0;

    if (!samples) {
      if (!audioBuffer) throw new Error('Audio buffer or samples16k is required.');
      samples = await decodeToMono16k(audioBuffer);
      decodeMs = performance.now() - t0;
    }

    const rawResult = await assessor.assess(samples, cleanSentence, {
      lang: 'en',
      accent: cleanAccent,
      prosody,
    });
    const totalMs = performance.now() - t0;

    return serializeAssessmentResult(rawResult, {
      sentence: cleanSentence,
      accent: cleanAccent,
      durationSeconds: samples.length / 16000,
      decodeMs,
      totalMs,
    });
  }

  return {
    getState: () => ({ ...state }),
    isReady: () => Boolean(assessor && state.status === MODEL_STATUS.READY),
    subscribe(listener) {
      listeners.add(listener);
      listener({ ...state });
      return () => listeners.delete(listener);
    },
    checkCache,
    loadModel,
    unloadModel,
    clearModel,
    assess,
  };
}
