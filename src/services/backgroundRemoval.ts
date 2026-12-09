import type { ExecutionMode, ProcessingProgress, QualityMode, RuntimeCapabilities } from '../types/image';
import {
  BackgroundRemovalPool,
  detectRuntimeCapabilities,
  type PoolProcessResult,
} from './workerPool';

export type RemovalResult = PoolProcessResult;

let sharedPoolPromise: Promise<BackgroundRemovalPool> | null = null;

function readPoolOverrideFromUrl(): number | undefined {
  if (typeof window === 'undefined') {
    return undefined;
  }
  const raw = new URLSearchParams(window.location.search).get('pool');
  if (!raw) {
    return undefined;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 8 ? parsed : undefined;
}

export async function getBackgroundRemovalPool(): Promise<BackgroundRemovalPool> {
  if (!sharedPoolPromise) {
    sharedPoolPromise = (async () => {
      const capabilities = await detectRuntimeCapabilities();
      const override = readPoolOverrideFromUrl();
      return new BackgroundRemovalPool(capabilities, override);
    })();
  }
  return sharedPoolPromise;
}

export async function getRuntimeCapabilities(): Promise<RuntimeCapabilities> {
  const pool = await getBackgroundRemovalPool();
  return pool.getCapabilities();
}

export async function warmupBackgroundRemovalModel(
  quality: QualityMode,
  onProgress?: (loadedBytes: number, totalBytes: number) => void,
): Promise<ExecutionMode> {
  const pool = await getBackgroundRemovalPool();
  return pool.warmup(quality, onProgress);
}

export async function removeImageBackground(
  file: File,
  quality: QualityMode,
  onProgress: (progress: ProcessingProgress) => void,
  onModeActive?: (mode: ExecutionMode, stepLabel: string) => void,
  preferSoloMaxThreads: boolean = false,
): Promise<PoolProcessResult> {
  const pool = await getBackgroundRemovalPool();
  return pool.processImage(
    file,
    quality,
    {
      onProgress,
      onModeActive,
    },
    preferSoloMaxThreads,
  );
}
