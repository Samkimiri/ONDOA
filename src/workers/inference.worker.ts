import { preload, removeBackground, type Config } from '@imgly/background-removal';
import { cachedModelFetch, MODEL_PUBLIC_PATH } from '../services/modelCache';
import type {
  ExecutionMode,
  FallbackStep,
  ModelVariant,
  ProcessingProgress,
} from '../types/image';
import {
  computeSafeOutputDimensions,
  computeScaledDimensions,
  computeTileGrid,
} from '../utils/largeImageMath';

export type WorkerRequest =
  | {
      type: 'init';
      requestId: string;
      executionMode: ExecutionMode;
      numThreads: number;
      model: ModelVariant;
    }
  | {
      type: 'process';
      jobId: string;
      file: File;
      step: FallbackStep;
      numThreads: number;
      thumbnailMaxDim: number;
    };

export type WorkerResponse =
  | {
      type: 'init-done';
      requestId: string;
      ok: boolean;
      error?: string;
    }
  | {
      type: 'progress';
      jobId: string;
      progress: ProcessingProgress;
    }
  | {
      type: 'result';
      jobId: string;
      resultBlob: Blob;
      thumbnailBlob: Blob;
      width: number;
      height: number;
      executionMode: ExecutionMode;
      durationMs: number;
    }
  | {
      type: 'error';
      jobId: string;
      isDecodeError: boolean;
      message: string;
    };

const nativeFetch = self.fetch.bind(self);

self.fetch = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  if (url.startsWith(MODEL_PUBLIC_PATH)) {
    return cachedModelFetch(input, init);
  }
  return nativeFetch(input, init);
}) as typeof self.fetch;

function applyThreadHint(numThreads: number): void {
  try {
    Object.defineProperty(navigator, 'hardwareConcurrency', {
      configurable: true,
      get: () => Math.max(1, numThreads),
    });
  } catch {
    // Ignore if environment marks hardwareConcurrency non-configurable
  }
}

function parseRgba8Dimensions(mimeType: string): { width: number; height: number } {
  const widthMatch = /width=(\d+)/i.exec(mimeType);
  const heightMatch = /height=(\d+)/i.exec(mimeType);
  if (!widthMatch || !heightMatch) {
    throw new Error(`Invalid raw mask MIME dimensions: "${mimeType}"`);
  }
  return {
    width: Number.parseInt(widthMatch[1], 10),
    height: Number.parseInt(heightMatch[1], 10),
  };
}

function mapProgress(key: string, current: number, total: number): ProcessingProgress {
  const percent =
    total > 0 ? Math.min(100, Math.max(0, Math.round((current / total) * 100))) : null;

  if (key.startsWith('fetch:')) {
    return {
      stage: 'downloading',
      label: 'Downloading AI model (cached for offline)...',
      percent,
    };
  }

  return {
    stage: 'processing',
    label: 'Removing background...',
    percent,
  };
}

async function createRgba8BlobFromCanvas(
  canvas: OffscreenCanvas,
): Promise<Blob> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('OffscreenCanvas 2D context unavailable.');
  }
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const mime = `image/x-rgba8;width=${canvas.width};height=${canvas.height}`;
  return new Blob([imageData.data], { type: mime });
}

async function maskBlobToOffscreenCanvas(maskBlob: Blob): Promise<OffscreenCanvas> {
  const { width, height } = parseRgba8Dimensions(maskBlob.type);
  const bytes = new Uint8ClampedArray(await maskBlob.arrayBuffer());
  const maskCanvas = new OffscreenCanvas(width, height);
  const ctx = maskCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('OffscreenCanvas 2D context unavailable for mask.');
  }
  ctx.putImageData(new ImageData(bytes, width, height), 0, 0);
  return maskCanvas;
}

function buildImglyConfig(
  device: 'gpu' | 'cpu',
  model: ModelVariant,
  progress?: Config['progress'],
): Config {
  return {
    publicPath: MODEL_PUBLIC_PATH,
    device,
    model,
    proxyToWorker: false,
    rescale: false,
    output: {
      format: 'image/x-rgba8',
      quality: 1,
    },
    ...(progress ? { progress } : {}),
  };
}

async function runSegmentationMask(
  inputRgbaBlob: Blob,
  step: FallbackStep,
  onProgress?: (progress: ProcessingProgress) => void,
): Promise<OffscreenCanvas> {
  const config = buildImglyConfig(
    step.device,
    step.model,
    onProgress
      ? (key: string, current: number, total: number) => {
          onProgress(mapProgress(key, current, total));
        }
      : undefined,
  );

  const maskBlob = await removeBackground(inputRgbaBlob, config);
  return maskBlobToOffscreenCanvas(maskBlob);
}

async function runTiledMask(
  sourceBitmap: ImageBitmap,
  step: FallbackStep,
  onProgress: (progress: ProcessingProgress) => void,
): Promise<OffscreenCanvas> {
  const maskW = Math.min(1024, sourceBitmap.width);
  const maskH = Math.min(1024, sourceBitmap.height);
  const combinedMask = new OffscreenCanvas(maskW, maskH);
  const combinedCtx = combinedMask.getContext('2d');
  if (!combinedCtx) {
    throw new Error('OffscreenCanvas 2D context unavailable for tiled mask.');
  }

  const tiles = computeTileGrid(sourceBitmap.width, sourceBitmap.height, 2, 2, 0.12);
  const scaleX = maskW / sourceBitmap.width;
  const scaleY = maskH / sourceBitmap.height;

  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i];
    const scaledTile = computeScaledDimensions(tile.width, tile.height, step.maxInputDim);
    const tileCanvas = new OffscreenCanvas(scaledTile.width, scaledTile.height);
    const tileCtx = tileCanvas.getContext('2d');
    if (!tileCtx) {
      throw new Error('Tile canvas 2D context unavailable.');
    }

    tileCtx.drawImage(
      sourceBitmap,
      tile.x,
      tile.y,
      tile.width,
      tile.height,
      0,
      0,
      scaledTile.width,
      scaledTile.height,
    );

    const tileRgba = await createRgba8BlobFromCanvas(tileCanvas);
    tileCanvas.width = 0;
    tileCanvas.height = 0;

    onProgress({
      stage: 'processing',
      label: `Processing tile ${i + 1} of ${tiles.length}...`,
      percent: Math.round(((i + 0.5) / tiles.length) * 100),
    });

    const tileMaskCanvas = await runSegmentationMask(tileRgba, step);
    const destX = tile.x * scaleX;
    const destY = tile.y * scaleY;
    const destW = tile.width * scaleX;
    const destH = tile.height * scaleY;

    combinedCtx.save();
    combinedCtx.globalCompositeOperation = i === 0 ? 'source-over' : 'lighter';
    combinedCtx.globalAlpha = i === 0 ? 1 : 0.75;
    combinedCtx.drawImage(tileMaskCanvas, destX, destY, destW, destH);
    combinedCtx.restore();

    tileMaskCanvas.width = 0;
    tileMaskCanvas.height = 0;
  }

  return combinedMask;
}

async function decodeFileToBitmap(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file);
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Unsupported or corrupt image data';
    const message = `Browser could not decode "${file.name}" (${file.type || 'unknown type'}): ${detail}`;
    const decodeErr = new Error(message);
    decodeErr.name = 'ImageDecodeError';
    throw decodeErr;
  }
}

async function encodeCutoutCanvas(
  sourceBitmap: ImageBitmap,
  maskCanvas: OffscreenCanvas,
  targetWidth: number,
  targetHeight: number,
): Promise<Blob> {
  const outCanvas = new OffscreenCanvas(targetWidth, targetHeight);
  try {
    const ctx = outCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('OffscreenCanvas 2D context unavailable for output.');
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(sourceBitmap, 0, 0, targetWidth, targetHeight);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(maskCanvas, 0, 0, targetWidth, targetHeight);
    ctx.globalCompositeOperation = 'source-over';
    return await outCanvas.convertToBlob({ type: 'image/png' });
  } finally {
    outCanvas.width = 0;
    outCanvas.height = 0;
  }
}

async function buildThumbnailBlob(
  resultBlob: Blob,
  width: number,
  height: number,
  maxDim: number,
): Promise<Blob> {
  const thumbDims = computeScaledDimensions(width, height, maxDim);
  const bitmap = await createImageBitmap(resultBlob, {
    resizeWidth: thumbDims.width,
    resizeHeight: thumbDims.height,
    resizeQuality: 'medium',
  });
  const thumbCanvas = new OffscreenCanvas(thumbDims.width, thumbDims.height);
  try {
    const ctx = thumbCanvas.getContext('2d');
    if (!ctx) {
      return resultBlob;
    }
    ctx.drawImage(bitmap, 0, 0, thumbDims.width, thumbDims.height);
    return await thumbCanvas.convertToBlob({ type: 'image/webp', quality: 0.82 });
  } catch {
    return resultBlob;
  } finally {
    bitmap.close();
    thumbCanvas.width = 0;
    thumbCanvas.height = 0;
  }
}

async function handleProcess(msg: Extract<WorkerRequest, { type: 'process' }>): Promise<void> {
  const startedAt = performance.now();
  const { jobId, file, step, numThreads, thumbnailMaxDim } = msg;
  applyThreadHint(numThreads);

  const reportProgress = (progress: ProcessingProgress) => {
    const response: WorkerResponse = { type: 'progress', jobId, progress };
    self.postMessage(response);
  };

  let decodeBitmap: ImageBitmap | null = null;
  let maskCanvas: OffscreenCanvas | null = null;
  let fullBitmap: ImageBitmap | null = null;

  try {
    reportProgress({
      stage: 'processing',
      label: `Decoding (${step.label})...`,
      percent: null,
    });

    decodeBitmap = await decodeFileToBitmap(file);
    const origWidth = decodeBitmap.width;
    const origHeight = decodeBitmap.height;

    if (step.tiled) {
      maskCanvas = await runTiledMask(decodeBitmap, step, reportProgress);
      decodeBitmap.close();
      decodeBitmap = null;
    } else {
      const scaled = computeScaledDimensions(origWidth, origHeight, step.maxInputDim);
      const inputCanvas = new OffscreenCanvas(scaled.width, scaled.height);
      let inputRgba: Blob;
      try {
        const inputCtx = inputCanvas.getContext('2d', { willReadFrequently: true });
        if (!inputCtx) {
          throw new Error('OffscreenCanvas 2D context unavailable for pre-scaling.');
        }
        inputCtx.imageSmoothingEnabled = true;
        inputCtx.imageSmoothingQuality = 'high';
        inputCtx.drawImage(decodeBitmap, 0, 0, scaled.width, scaled.height);
        inputRgba = await createRgba8BlobFromCanvas(inputCanvas);
      } finally {
        decodeBitmap.close();
        decodeBitmap = null;
        inputCanvas.width = 0;
        inputCanvas.height = 0;
      }

      maskCanvas = await runSegmentationMask(inputRgba, step, reportProgress);
    }

    // Apply alpha mask back onto full-size original (or capped safe canvas on ultra-huge images)
    const safeDims = computeSafeOutputDimensions(origWidth, origHeight);
    let outWidth = safeDims.width;
    let outHeight = safeDims.height;

    fullBitmap = await createImageBitmap(file, {
      resizeWidth: outWidth,
      resizeHeight: outHeight,
      resizeQuality: 'high',
    });

    let resultBlob: Blob;
    try {
      resultBlob = await encodeCutoutCanvas(fullBitmap, maskCanvas, outWidth, outHeight);
    } catch {
      // Fallback if full-resolution output canvas hit GPU/RAM allocation limits
      fullBitmap.close();
      fullBitmap = null;
      const fallbackDims = computeSafeOutputDimensions(origWidth, origHeight, 4096, 16_777_216);
      outWidth = fallbackDims.width;
      outHeight = fallbackDims.height;
      fullBitmap = await createImageBitmap(file, {
        resizeWidth: outWidth,
        resizeHeight: outHeight,
        resizeQuality: 'high',
      });
      resultBlob = await encodeCutoutCanvas(fullBitmap, maskCanvas, outWidth, outHeight);
    }

    fullBitmap.close();
    fullBitmap = null;
    maskCanvas.width = 0;
    maskCanvas.height = 0;
    maskCanvas = null;

    const thumbnailBlob = await buildThumbnailBlob(
      resultBlob,
      outWidth,
      outHeight,
      thumbnailMaxDim,
    );

    const response: WorkerResponse = {
      type: 'result',
      jobId,
      resultBlob,
      thumbnailBlob,
      width: outWidth,
      height: outHeight,
      executionMode: step.executionMode,
      durationMs: Math.round(performance.now() - startedAt),
    };
    self.postMessage(response);
  } catch (error) {
    const isDecodeErr = error instanceof Error && error.name === 'ImageDecodeError';
    const message =
      error instanceof Error && error.message.trim() !== ''
        ? error.message
        : 'Worker inference failed.';
    const response: WorkerResponse = {
      type: 'error',
      jobId,
      isDecodeError: isDecodeErr,
      message,
    };
    self.postMessage(response);
  } finally {
    decodeBitmap?.close();
    fullBitmap?.close();
    if (maskCanvas) {
      maskCanvas.width = 0;
      maskCanvas.height = 0;
    }
  }
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const data = event.data;
  if (data.type === 'init') {
    applyThreadHint(data.numThreads);
    const device = data.executionMode === 'webgpu' ? 'gpu' : 'cpu';
    const config = buildImglyConfig(device, data.model);
    void preload(config)
      .then(async () => {
        if (device === 'gpu') {
          // Verify WebGPU inference actually completes (catches broken/stalled headless adapters)
          const smokeBytes = new Uint8ClampedArray(16 * 16 * 4);
          const smokeBlob = new Blob([smokeBytes], {
            type: 'image/x-rgba8;width=16;height=16',
          });
          await removeBackground(smokeBlob, config);
        }
        const res: WorkerResponse = {
          type: 'init-done',
          requestId: data.requestId,
          ok: true,
        };
        self.postMessage(res);
      })
      .catch((error: unknown) => {
        const res: WorkerResponse = {
          type: 'init-done',
          requestId: data.requestId,
          ok: false,
          error: error instanceof Error ? error.message : 'Preload failed',
        };
        self.postMessage(res);
      });
    return;
  }

  if (data.type === 'process') {
    void handleProcess(data);
  }
};
