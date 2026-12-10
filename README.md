# Ondoa

**Remove backgrounds in seconds** — a fast, private, browser-based image background remover with zero file-size, batch-count, or usage limits. All AI segmentation and image compositing happen locally on your device with no backend, no user accounts, and no API keys.

## Features

- **No Limits**: Supports **JPG, PNG, WebP, AVIF, BMP, and GIF** (and any browser-decodable image) with no file size cap, no dimension cap, and no batch count limit.
- **Fast & Resilient Inference**:
  - Dedicated **Web Worker pool** sized automatically from `navigator.hardwareConcurrency` and `navigator.deviceMemory` so inference never blocks the UI thread.
  - Automatic per-image **fallback chain**: WebGPU → Multi-threaded WASM → Single-threaded WASM → Compact model → Low-memory scale → Tiled `2×2` low-memory mode.
  - Automatic pool shrinking and job requeueing if memory pressure or a worker crash occurs.
  - **Fast / Best quality** toggle (`isnet_quint8` vs `isnet_fp16`, defaulting to Fast).
- **Offline Ready**: Preloads and caches AI model/WASM assets in Cache Storage via a Service Worker with exponential backoff retries; works completely offline after the first load.
- **Large-Batch Ready**:
  - Parallel job queue with **Pause**, **Resume**, **Cancel**, total progress bar, and **ETA**.
  - Windowed **virtualized grid** (`> 12` images) with lazy thumbnails and **IndexedDB spillover** so 200+ images keep RAM usage low.
  - **Streaming ZIP download** (`client-zip` + Service Worker stream bridge) for **Download all** so massive batches export without exhausting memory.
- **Comparison & Custom Backdrops**: Interactive Before/After comparison slider over a checkerboard transparency backdrop, plus solid color and custom image backgrounds exported at original resolution.

## Privacy

Your images **never leave your device**. Segmentation runs locally via WebGPU / WebAssembly inside Web Workers in your browser. On the first run, the browser fetches the open-source segmentation model assets from IMG.LY's CDN and caches them locally in Cache Storage for offline reuse.

## Tech Stack

- [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vite.dev/)
- [Tailwind CSS v4](https://tailwindcss.com/) (`@tailwindcss/vite`)
- [@imgly/background-removal](https://github.com/imgly/background-removal-js) (Web Workers + ONNX Runtime Web)
- [Motion](https://motion.dev/) (`motion/react`)
- [client-zip](https://github.com/Touffy/client-zip) (streaming ZIP exports)
- [Vitest](https://vitest.dev/) + [Oxlint](https://oxc.rs/)

## Local Setup

### Prerequisites

- Node.js 20+ and npm 10+

### Install & Run

```bash
git clone https://github.com/Samkimiri/ONDOA.git
cd ONDOA
npm install
npm run dev
```

Open the local URL printed by Vite (by default `http://localhost:5173`).

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server (with COOP/COEP headers enabled) |
| `npm run build` | Type-check and build the production bundle in `dist/` |
| `npm run preview` | Preview the production build locally |
| `npm run typecheck` | Run TypeScript type checking (`tsc -b --noEmit`) |
| `npm run lint` | Lint source files with `oxlint` |
| `npm test` | Run unit tests with Vitest |

## Deployment Notes

For multi-threaded WebAssembly performance (`SharedArrayBuffer`), serve the production build with Cross-Origin Isolation headers:

```text
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: credentialless
```

## License

Licensed under the [GNU Affero General Public License v3.0 (AGPL-3.0)](./LICENSE).
