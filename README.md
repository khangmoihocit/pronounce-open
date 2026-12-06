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

## Deploy (Cloudflare Pages / Static Hosting)

1. Set environment variables (see `.env.example`):
   - `VITE_MODEL_URL`: URL to `model_int8.onnx` (defaults to Hugging Face `OpenPronounce/wav2vec2-base-phones-en`; for best regional speed in production, upload `model_int8.onnx` to Cloudflare R2 and point `VITE_MODEL_URL` there).
   - `VITE_ALLOWED_ORIGINS`: Comma-separated list of parent domains allowed to message the widget (e.g. `https://fluentnova.site`).
   - `VITE_SOURCE_REPO_URL`: Public GitHub URL of your fork/deployment of this AGPL-3.0 widget.
2. Build & deploy `dist/` (`npm run build`). `public/_headers` automatically configures `Cross-Origin-Resource-Policy: cross-origin` and immutable caching for `/models/*` and `/ort/*`.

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
