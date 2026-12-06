/**
 * Runtime configuration resolved from built-in defaults and optional URL search params.
 * URL params allow the parent app (e.g. FluentNova) to override theme, embed mode,
 * parentOrigin, or CDN model URL without needing .env files.
 */

const DEFAULT_MODEL_URL =
  'https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en/resolve/main/onnx/model_int8.onnx';

const DEFAULT_SOURCE_REPO_URL = 'https://github.com/OpenPronounce/OpenPronounce';

const PRODUCTION_ALLOWED_ORIGINS = [
  'https://fluentnova.site',
  'https://www.fluentnova.site',
];

const LOCAL_DEV_ALLOWED_ORIGINS = [
  'http://localhost:5173',
];

export function getWidgetConfig() {
  const params = new URLSearchParams(window.location.search);
  const host = window.location.hostname;
  const isLocalHost = host === 'localhost' || host === '127.0.0.1';

  const embed = params.get('embed') === '1';
  const themeParam = params.get('theme');
  const theme = themeParam === 'dark' || themeParam === 'light' ? themeParam : 'auto';
  const useWebGpu = params.get('ep') === 'webgpu';
  const modelUrl = params.get('modelUrl') || DEFAULT_MODEL_URL;
  const dataUrl = params.get('dataUrl') || '/models/';
  const ortBaseUrl = params.get('ortUrl') || '/ort/';
  const sourceRepoUrl = params.get('sourceUrl') || DEFAULT_SOURCE_REPO_URL;

  const allowedOrigins = isLocalHost
    ? [...PRODUCTION_ALLOWED_ORIGINS, ...LOCAL_DEV_ALLOWED_ORIGINS]
    : [...PRODUCTION_ALLOWED_ORIGINS];

  const parentOriginParam = params.get('parentOrigin');
  const preferredParentOrigin = parentOriginParam && allowedOrigins.includes(parentOriginParam)
    ? parentOriginParam
    : null;

  return {
    embed,
    theme,
    useWebGpu,
    modelUrl,
    dataUrl,
    ortBaseUrl,
    sourceRepoUrl,
    allowedOrigins,
    preferredParentOrigin,
  };
}
