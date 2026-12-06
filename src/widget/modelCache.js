/**
 * Persistent browser cache for the quantized student.int8.onnx model (~123 MB)
 * using the standard Cache API so learners only download the model once.
 */

const CACHE_NAME = 'openpronounce-widget-model-v1';

function hasCacheApi() {
  return typeof window !== 'undefined' && 'caches' in window;
}

export async function isModelCached(modelUrl) {
  if (!hasCacheApi()) return false;
  try {
    const cache = await window.caches.open(CACHE_NAME);
    const match = await cache.match(modelUrl);
    return Boolean(match);
  } catch {
    return false;
  }
}

export async function getCachedModelBytes(modelUrl) {
  if (!hasCacheApi()) return null;
  try {
    const cache = await window.caches.open(CACHE_NAME);
    const response = await cache.match(modelUrl);
    if (!response) return null;
    const buffer = await response.arrayBuffer();
    return new Uint8Array(buffer);
  } catch {
    return null;
  }
}

export async function clearCachedModel(modelUrl) {
  if (!hasCacheApi()) return false;
  try {
    const cache = await window.caches.open(CACHE_NAME);
    const deletedEntry = modelUrl ? await cache.delete(modelUrl) : false;
    const deletedBucket = await window.caches.delete(CACHE_NAME);
    return deletedEntry || deletedBucket;
  } catch {
    return false;
  }
}

export async function downloadAndCacheModel(modelUrl, onProgress) {
  const response = await fetch(modelUrl, { mode: 'cors', credentials: 'omit' });
  if (!response.ok) {
    throw new Error(`Không thể tải model (${response.status} ${response.statusText})`);
  }

  const totalBytes = Number(response.headers.get('Content-Length')) || 0;
  let bytes;

  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const chunks = [];
    let loadedBytes = 0;

    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loadedBytes += value.byteLength;
      onProgress?.({
        loadedBytes,
        totalBytes,
        fraction: totalBytes > 0 ? Math.min(1, loadedBytes / totalBytes) : null,
      });
    }

    bytes = new Uint8Array(loadedBytes);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    chunks.length = 0;
  } else {
    const buffer = await response.arrayBuffer();
    bytes = new Uint8Array(buffer);
    onProgress?.({
      loadedBytes: bytes.byteLength,
      totalBytes: bytes.byteLength,
      fraction: 1,
    });
  }

  if (hasCacheApi()) {
    try {
      const cache = await window.caches.open(CACHE_NAME);
      const cacheResponse = new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(bytes.byteLength),
        },
      });
      await cache.put(modelUrl, cacheResponse);
    } catch (err) {
      console.warn('[pronounce-widget] Unable to store model in Cache API:', err);
    }
  }

  return bytes;
}
