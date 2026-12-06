# pronounce-widget

Embeddable English read-speech pronunciation assessment widget (`iframe` + `postMessage`) powered by [OpenPronounce](https://github.com/OpenPronounce/OpenPronounce) and ONNX Runtime Web (`student.int8.onnx` ~123 MB).

- **100% Client-side AI:** Runs completely inside the user's browser via WebAssembly / WebGPU. Zero AI load on your backend VPS.
- **On-Demand Model Download + Persistent Cache:** Shows a clear **"Tải Model (123 MB)"** button so users download `student.int8.onnx` once and cache it in the browser Cache API.
- **English Read-Speech:** Uses CMUdict (BSD-style) + OpenPronounce student GOP/scorer models (no `espeak-ng` GPL-3 binary required).

## Quick Start

```bash
npm install
npm run prepare:assets
npm run dev
```

- Standalone demo: `http://127.0.0.1:8765/`
- Embeddable iframe mode: `http://127.0.0.1:8765/?embed=1&theme=light`

## Deploy (Vercel / Cloudflare Pages / Static Hosting)

Zero-config deployment — no `.env` file or environment variables required (`src/widget/config.js` includes built-in defaults, and optional overrides like `?modelUrl=...`, `?sourceUrl=...`, `?parentOrigin=...` can be passed via URL query params):

1. Build & deploy `dist/` (`npm ci && npm run build`).
2. `vercel.json` (for Vercel) and `public/_headers` (for Cloudflare Pages) automatically configure `Cross-Origin-Resource-Policy: cross-origin`, CORS, and `immutable` caching for `/models/*` and `/ort/*`.

## `postMessage` Protocol

### Parent → Widget
- `PRONOUNCE_PING`: requests current model status.
- `PRONOUNCE_LOAD_MODEL`: triggers model download/initialization.
- `PRONOUNCE_ASSESS`: `{ requestId, segmentId, sentence, accent?, audioBuffer, prosody? }` (`accent`: `'us' | 'uk'`, defaults to `'us'`; uses CMUdict for US and Britfone MIT for UK).

### Widget → Parent
- `PRONOUNCE_WIDGET_READY`: sent once the bridge is initialized.
- `PRONOUNCE_MODEL_STATUS`: `{ status, cached, progress, loadedBytes, totalBytes, backend, threads, error }`.
- `PRONOUNCE_ASSESS_RESULT`: `{ requestId, segmentId, result }` where `result` includes `score`, `scores` (`total`, `accuracy`, `fluency`, `prosodic`), `words` (per-word & phoneme breakdown), `reliable`, `reasons`, and `timings`.
- `PRONOUNCE_ASSESS_ERROR`: `{ requestId, segmentId, error }`.

## Licence

Licensed under **GNU Affero General Public License v3.0 or later (AGPL-3.0-or-later)**. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
