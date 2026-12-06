/**
 * Runtime configuration resolved from URL search params and Vite environment variables.
 * URL params allow the parent app (e.g. FluentNova) to override theme, embed mode,
 * parentOrigin, or CDN model URL without rebuilding the widget.
 */

const DEFAULT_MODEL_URL =
  'https://huggingface.co/OpenPronounce/wav2vec2-base-phones-en/resolve/main/onnx/model_int8.onnx';

const DEFAULT_SOURCE_REPO_URL = 'https://github.com/OpenPronounce/OpenPronounce';

function parseAllowedOrigins(raw) {
  if (!raw || raw.trim() === '*') return ['*'];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function getWidgetConfig() {
  const params = new URLSearchParams(window.location.search);
  const env = import.meta.env ?? {};

  const embed = params.get('embed') === '1';
  const themeParam = params.get('theme');
  const theme = themeParam === 'dark' || themeParam === 'light' ? themeParam : 'auto';
  const useWebGpu = params.get('ep') === 'webgpu';
  const modelUrl = params.get('modelUrl') || env.VITE_MODEL_URL || DEFAULT_MODEL_URL;
  const dataUrl = params.get('dataUrl') || '/models/';
  const ortBaseUrl = params.get('ortUrl') || '/ort/';
  const sourceRepoUrl = params.get('sourceUrl') || env.VITE_SOURCE_REPO_URL || DEFAULT_SOURCE_REPO_URL;

  const envOrigins = parseAllowedOrigins(env.VITE_ALLOWED_ORIGINS || '*');
  const parentOriginParam = params.get('parentOrigin');
  const allowedOrigins = parentOriginParam
    ? Array.from(new Set([...envOrigins.filter((o) => o !== '*'), parentOriginParam]))
    : envOrigins;

  return {
    embed,
    theme,
    useWebGpu,
    modelUrl,
    dataUrl,
    ortBaseUrl,
    sourceRepoUrl,
    allowedOrigins,
  };
}
