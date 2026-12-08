# Ondoa

**Remove backgrounds in seconds** — a fast, private, browser-based image background remover. All AI segmentation and image compositing happen locally on your device with no backend, no user accounts, and no API keys.

## Features

- **Flexible Input**: Drag and drop files, pick from disk, or paste directly from your clipboard (`Ctrl+V` / `Cmd+V`).
- **Validated Uploads**: Supports **JPG**, **PNG**, and **WebP** images up to **15 MB** each, with clear inline error feedback.
- **Sequential Batch Processing**: Upload up to **10 images** at once; processed one at a time in a Web Worker with per-image status (`Queued`, `Downloading model`, `Processing`, `Ready`, `Failed`).
- **Real Progress Tracking**: Displays actual model-download progress on first use and real segmentation progress during processing.
- **Before / After Comparison Slider**: Smooth, pointer- and keyboard-accessible split comparison view over a checkerboard transparency backdrop.
- **Custom Backgrounds**: Keep transparency, pick from curated solid colors or any hex color, or upload a custom background image (cover-fit at original dimensions).
- **Full-Resolution Exports**: Download individual images as original-resolution PNGs (`<name>-ondoa.png`) or export every completed image in a single ZIP archive (**Download all**).
- **Resilient Controls**: Per-image **Remove** and **Re-run / Retry** actions, plus **Clear all**.
- **Accessible & Adaptive UI**: Mobile-first layout, light and dark modes, visible keyboard focus states, and full respect for `prefers-reduced-motion`.

## Privacy

Your images **never leave your device**. Segmentation runs locally via WebAssembly / WebGPU inside your browser. On the first run, the browser downloads the open-source segmentation model assets from IMG.LY's CDN and caches them locally for subsequent runs.

## Tech Stack

- [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/)
- [Vite](https://vite.dev/)
- [Tailwind CSS v4](https://tailwindcss.com/) (`@tailwindcss/vite`)
- [@imgly/background-removal](https://github.com/imgly/background-removal-js) (Web Worker + ONNX Runtime Web)
- [Motion](https://motion.dev/) (`motion/react`)
- [JSZip](https://stuk.github.io/jszip/)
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
