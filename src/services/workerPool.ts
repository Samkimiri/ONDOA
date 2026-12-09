import type {
  ExecutionMode,
  FallbackStep,
  ModelVariant,
  ProcessingProgress,
  QualityMode,
  RuntimeCapabilities,
} from '../types/image';
import type { WorkerRequest, WorkerResponse } from '../workers/inference.worker';
import {
  ImageDecodeError,
  buildFallbackChain,
  isMemoryPressureError,
  qualityToModel,
  runWithFallbackChain,
} from './fallbackChain';
import { preloadModelAssets } from './modelCache';

export interface PoolProcessCallbacks {
  onProgress: (progress: ProcessingProgress) => void;
  onModeActive?: (mode: ExecutionMode, stepLabel: string) => void;
}

export interface PoolProcessResult {
  resultBlob: Blob;
  thumbnailBlob: Blob;
  width: number;
  height: number;
  executionMode: ExecutionMode;
  fallbackLabel: string | null;
  durationMs: number;
}

interface WorkerSlot {
  id: number;
  worker: Worker;
  busy: boolean;
  key: string;
  activeJobReject: ((err: Error) => void) | null;
}

interface GpuAdapterLike {
  isFallbackAdapter?: boolean;
  info?: {
    isFallbackAdapter?: boolean;
  };
}

type NavigatorWithMemory = Navigator & {
  deviceMemory?: number;
  gpu?: {
    requestAdapter?: () => Promise<GpuAdapterLike | null>;
  };
};

export async function detectRuntimeCapabilities(): Promise<RuntimeCapabilities> {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as NavigatorWithMemory)
      : null;
  let hasWebGpu = false;
  if (nav?.gpu && typeof nav.gpu.requestAdapter === 'function') {
    try {
      const adapter = (await nav.gpu.requestAdapter()) as GpuAdapterLike | null;
      const isSoftwareFallback = Boolean(
        adapter?.isFallbackAdapter || adapter?.info?.isFallbackAdapter,
      );
      hasWebGpu = adapter !== null && !isSoftwareFallback;
    } catch {
      hasWebGpu = false;
    }
  }

  const hardwareConcurrency = Math.max(1, nav?.hardwareConcurrency ?? 4);
  const deviceMemoryGb = Math.max(1, nav?.deviceMemory ?? 4);
  const isolated =
    typeof globalThis.crossOriginIsolated === 'boolean'
      ? globalThis.crossOriginIsolated
      : false;

  return {
    webgpu: hasWebGpu,
    crossOriginIsolated: isolated,
    hardwareConcurrency,
    deviceMemoryGb,
  };
}

export function computePoolSize(
  capabilities: RuntimeCapabilities,
  executionMode: ExecutionMode,
  maxOverride?: number,
): number {
  let base: number;
  if (capabilities.deviceMemoryGb <= 2) {
    base = 1;
  } else if (executionMode === 'webgpu') {
    base = capabilities.deviceMemoryGb >= 4 ? 2 : 1;
  } else if (executionMode === 'wasm-mt') {
    const byMem = capabilities.deviceMemoryGb >= 6 ? 4 : 2;
    base = Math.max(1, Math.min(4, capabilities.hardwareConcurrency, byMem));
  } else {
    base = Math.max(
      1,
      Math.min(
        4,
        capabilities.hardwareConcurrency,
        capabilities.deviceMemoryGb >= 6 ? 4 : 2,
      ),
    );
  }

  if (typeof maxOverride === 'number' && maxOverride >= 1) {
    return Math.min(base, Math.floor(maxOverride));
  }
  return base;
}

export function computeWorkerThreads(
  capabilities: RuntimeCapabilities,
  executionMode: ExecutionMode,
  poolSize: number,
): number {
  if (executionMode === 'wasm-st' || executionMode === 'webgpu') {
    return 1;
  }
  return Math.max(1, Math.floor(capabilities.hardwareConcurrency / Math.max(1, poolSize)));
}

export interface WorkerStepConfig {
  numThreads: number;
  slotKey: string;
  useSolo: boolean;
}

/**
 * Resolves the thread count and worker slot key for an inference step,
 * opting into all available threads only when a solo job actually gains threads.
 */
export function resolveWorkerStepConfig(
  capabilities: RuntimeCapabilities,
  executionMode: ExecutionMode,
  model: ModelVariant,
  poolSize: number,
  preferSoloMaxThreads: boolean = false,
): WorkerStepConfig {
  const normalThreads = computeWorkerThreads(capabilities, executionMode, poolSize);
  const soloThreads = computeWorkerThreads(capabilities, executionMode, 1);
  const useSolo =
    preferSoloMaxThreads &&
    executionMode === 'wasm-mt' &&
    soloThreads > normalThreads;
  return {
    numThreads: useSolo ? soloThreads : normalThreads,
    slotKey: useSolo
      ? `${executionMode}:solo:${model}`
      : `${executionMode}:${model}`,
    useSolo,
  };
}

export class BackgroundRemovalPool {
  private readonly capabilities: RuntimeCapabilities;
  private readonly slots: WorkerSlot[] = [];
  private readonly waiters: Array<() => void> = [];
  private nextSlotId = 1;
  private maxWorkersCap: number;
  private preferredPoolOverride?: number;
  private webgpuDisabled = false;
  private warmupPromise: Promise<ExecutionMode> | null = null;
  private disposed = false;

  constructor(capabilities: RuntimeCapabilities, preferredPoolOverride?: number) {
    this.capabilities = capabilities;
    this.preferredPoolOverride = preferredPoolOverride;
    const primaryMode: ExecutionMode = capabilities.webgpu
      ? 'webgpu'
      : capabilities.crossOriginIsolated && capabilities.hardwareConcurrency > 1
        ? 'wasm-mt'
        : 'wasm-st';
    this.maxWorkersCap = computePoolSize(
      capabilities,
      primaryMode,
      preferredPoolOverride,
    );
  }

  getCapabilities(): RuntimeCapabilities {
    return this.capabilities;
  }

  getCurrentConcurrency(): number {
    return Math.max(1, this.maxWorkersCap);
  }

  shrinkPoolOnPressure(): number {
    const next = Math.max(1, Math.floor(this.maxWorkersCap / 2));
    this.maxWorkersCap = next;

    // Terminate idle workers beyond the reduced cap to free WASM/GPU memory
    while (this.slots.length > next) {
      const idleIndex = this.slots.findIndex((slot) => !slot.busy);
      if (idleIndex === -1) {
        break;
      }
      const [removed] = this.slots.splice(idleIndex, 1);
      removed.worker.terminate();
    }
    return next;
  }

  async warmup(
    quality: QualityMode,
    onProgress?: (loadedBytes: number, totalBytes: number) => void,
  ): Promise<ExecutionMode> {
    const run = (async (): Promise<ExecutionMode> => {
      const model: ModelVariant = qualityToModel(quality);
      const candidateModes: ExecutionMode[] = [];
      if (this.capabilities.webgpu && !this.webgpuDisabled) {
        candidateModes.push('webgpu');
      }
      if (this.capabilities.crossOriginIsolated && this.capabilities.hardwareConcurrency > 1) {
        candidateModes.push('wasm-mt');
      }
      candidateModes.push('wasm-st');

      let lastError: unknown;
      for (const mode of candidateModes) {
        try {
          await preloadModelAssets(model, mode === 'webgpu', onProgress);
          const key = `${mode}:${model}`;
          const poolSize = this.getEffectivePoolSize(mode);
          const threads = computeWorkerThreads(this.capabilities, mode, poolSize);
          const slot = this.createOrGetSlot(key, mode, threads);
          slot.busy = true;
          try {
            await this.initSlot(slot, mode, threads, model);
          } finally {
            slot.busy = false;
            this.notifyWaiters();
          }
          return mode;
        } catch (err) {
          lastError = err;
          if (mode === 'webgpu') {
            this.webgpuDisabled = true;
          }
        }
      }

      throw lastError instanceof Error
        ? lastError
        : new Error('Model warmup failed across available runtimes.');
    })();

    this.warmupPromise = run;
    try {
      return await run;
    } finally {
      if (this.warmupPromise === run) {
        this.warmupPromise = null;
      }
    }
  }

  async processImage(
    file: File,
    quality: QualityMode,
    callbacks: PoolProcessCallbacks,
    preferSoloMaxThreads: boolean = false,
  ): Promise<PoolProcessResult> {
    if (this.warmupPromise) {
      await this.warmupPromise.catch(() => undefined);
    }

    const effectiveCaps: RuntimeCapabilities = {
      ...this.capabilities,
      webgpu: this.capabilities.webgpu && !this.webgpuDisabled,
    };
    const chain = buildFallbackChain(quality, effectiveCaps);
    const primaryModel = qualityToModel(quality);

    // Ensure model assets are cached once before parallel workers fetch them
    await preloadModelAssets(primaryModel, effectiveCaps.webgpu);

    const { result, step, usedFallback } = await runWithFallbackChain(
      chain,
      async (fallbackStep) => {
        if (fallbackStep.model !== primaryModel) {
          await preloadModelAssets(fallbackStep.model, false);
        }
        callbacks.onModeActive?.(fallbackStep.executionMode, fallbackStep.label);
        return await this.runStepInWorker(
          file,
          fallbackStep,
          callbacks.onProgress,
          preferSoloMaxThreads,
        );
      },
      {
        onStepFallback: (failedStep) => {
          if (failedStep.executionMode === 'webgpu') {
            this.webgpuDisabled = true;
          }
        },
        onMemoryPressure: () => {
          this.shrinkPoolOnPressure();
        },
      },
    );

    return {
      resultBlob: result.resultBlob,
      thumbnailBlob: result.thumbnailBlob,
      width: result.width,
      height: result.height,
      executionMode: step.executionMode,
      fallbackLabel: usedFallback ? step.label : null,
      durationMs: result.durationMs,
    };
  }

  dispose(): void {
    this.disposed = true;
    for (const slot of this.slots) {
      slot.activeJobReject?.(new Error('Worker pool disposed.'));
      slot.worker.terminate();
    }
    this.slots.length = 0;
    while (this.waiters.length > 0) {
      const resolve = this.waiters.shift();
      resolve?.();
    }
  }

  private getEffectivePoolSize(mode: ExecutionMode): number {
    const computed = computePoolSize(
      this.capabilities,
      mode,
      this.preferredPoolOverride,
    );
    return Math.max(1, Math.min(this.maxWorkersCap, computed));
  }

  private createOrGetSlot(
    key: string,
    mode: ExecutionMode,
    _threads: number,
  ): WorkerSlot {
    const existingIdle = this.slots.find((slot) => !slot.busy && slot.key === key);
    if (existingIdle) {
      return existingIdle;
    }

    const limit = this.getEffectivePoolSize(mode);
    if (this.slots.length >= limit) {
      const anyIdleIdx = this.slots.findIndex((slot) => !slot.busy);
      if (anyIdleIdx !== -1) {
        const [evicted] = this.slots.splice(anyIdleIdx, 1);
        evicted.worker.terminate();
      }
    }

    const worker = new Worker(
      new URL('../workers/inference.worker.ts', import.meta.url),
      { type: 'module' },
    );
    const slot: WorkerSlot = {
      id: this.nextSlotId++,
      worker,
      busy: false,
      key,
      activeJobReject: null,
    };

    worker.onerror = () => {
      slot.activeJobReject?.(new Error('Worker crashed under memory pressure.'));
      this.removeSlot(slot);
      this.shrinkPoolOnPressure();
    };

    this.slots.push(slot);
    return slot;
  }

  private removeSlot(target: WorkerSlot): void {
    const idx = this.slots.indexOf(target);
    if (idx !== -1) {
      this.slots.splice(idx, 1);
    }
    try {
      target.worker.terminate();
    } catch {
      // Ignore already terminated worker
    }
    this.notifyWaiters();
  }

  private notifyWaiters(): void {
    while (this.waiters.length > 0) {
      const hasCapacity =
        this.slots.some((s) => !s.busy) || this.slots.length < this.maxWorkersCap;
      if (!hasCapacity) {
        break;
      }
      const next = this.waiters.shift();
      next?.();
    }
  }

  private async acquireSlot(
    key: string,
    mode: ExecutionMode,
    threads: number,
  ): Promise<WorkerSlot> {
    while (!this.disposed) {
      const idleMatch = this.slots.find((slot) => !slot.busy && slot.key === key);
      if (idleMatch) {
        idleMatch.busy = true;
        return idleMatch;
      }

      const limit = this.getEffectivePoolSize(mode);
      if (this.slots.length < limit) {
        const slot = this.createOrGetSlot(key, mode, threads);
        slot.busy = true;
        return slot;
      }

      const idleOtherIdx = this.slots.findIndex((slot) => !slot.busy);
      if (idleOtherIdx !== -1) {
        const [evicted] = this.slots.splice(idleOtherIdx, 1);
        evicted.worker.terminate();
        const slot = this.createOrGetSlot(key, mode, threads);
        slot.busy = true;
        return slot;
      }

      await new Promise<void>((resolve) => {
        this.waiters.push(resolve);
      });
    }
    throw new Error('Worker pool was disposed.');
  }

  private initSlot(
    slot: WorkerSlot,
    executionMode: ExecutionMode,
    numThreads: number,
    model: ModelVariant,
  ): Promise<void> {
    const requestId = crypto.randomUUID();
    const timeoutMs = executionMode === 'webgpu' ? 10_000 : 60_000;
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        slot.worker.removeEventListener('message', handleMessage);
        this.removeSlot(slot);
        reject(new Error(`Worker init (${executionMode}) timed out after ${timeoutMs}ms.`));
      }, timeoutMs);

      const handleMessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        if (msg.type === 'init-done' && msg.requestId === requestId) {
          window.clearTimeout(timer);
          slot.worker.removeEventListener('message', handleMessage);
          if (msg.ok) {
            resolve();
          } else {
            reject(new Error(msg.error ?? 'Worker initialization failed.'));
          }
        }
      };
      slot.worker.addEventListener('message', handleMessage);
      const req: WorkerRequest = {
        type: 'init',
        requestId,
        executionMode,
        numThreads,
        model,
      };
      slot.worker.postMessage(req);
    });
  }

  private async runStepInWorker(
    file: File,
    step: FallbackStep,
    onProgress: (progress: ProcessingProgress) => void,
    preferSoloMaxThreads: boolean = false,
  ): Promise<{
    resultBlob: Blob;
    thumbnailBlob: Blob;
    width: number;
    height: number;
    durationMs: number;
  }> {
    const limit = this.getEffectivePoolSize(step.executionMode);
    const { numThreads, slotKey: key } = resolveWorkerStepConfig(
      this.capabilities,
      step.executionMode,
      step.model,
      limit,
      preferSoloMaxThreads,
    );
    const slot = await this.acquireSlot(key, step.executionMode, numThreads);
    const jobId = crypto.randomUUID();
    const timeoutMs = step.executionMode === 'webgpu' ? 25_000 : 120_000;

    try {
      return await new Promise((resolve, reject) => {
        const timer = window.setTimeout(() => {
          slot.worker.removeEventListener('message', handleMessage);
          slot.activeJobReject = null;
          this.removeSlot(slot);
          reject(new Error(`Inference (${step.label}) timed out after ${timeoutMs}ms.`));
        }, timeoutMs);

        slot.activeJobReject = (err: Error) => {
          window.clearTimeout(timer);
          reject(err);
        };

        const handleMessage = (event: MessageEvent<WorkerResponse>) => {
          const msg = event.data;
          if (!('jobId' in msg) || msg.jobId !== jobId) {
            return;
          }
          if (msg.type === 'progress') {
            onProgress(msg.progress);
            return;
          }

          window.clearTimeout(timer);
          slot.worker.removeEventListener('message', handleMessage);
          slot.activeJobReject = null;

          if (msg.type === 'result') {
            resolve({
              resultBlob: msg.resultBlob,
              thumbnailBlob: msg.thumbnailBlob,
              width: msg.width,
              height: msg.height,
              durationMs: msg.durationMs,
            });
            return;
          }

          if (msg.type === 'error') {
            if (msg.isDecodeError) {
              reject(new ImageDecodeError(msg.message));
            } else {
              const err = new Error(msg.message);
              if (isMemoryPressureError(err)) {
                this.removeSlot(slot);
              }
              reject(err);
            }
          }
        };

        slot.worker.addEventListener('message', handleMessage);
        const req: WorkerRequest = {
          type: 'process',
          jobId,
          file,
          step,
          numThreads,
          thumbnailMaxDim: 380,
        };
        slot.worker.postMessage(req);
      });
    } finally {
      slot.activeJobReject = null;
      slot.busy = false;
      this.notifyWaiters();
    }
  }
}
