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

type NavigatorWithMemory = Navigator & {
  deviceMemory?: number;
  gpu?: {
    requestAdapter?: () => Promise<unknown | null>;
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
      const adapter = await nav.gpu.requestAdapter();
      hasWebGpu = adapter !== null;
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
    const byCores = Math.floor(capabilities.hardwareConcurrency / 2);
    const byMem = capabilities.deviceMemoryGb >= 8 ? 4 : 2;
    base = Math.max(1, Math.min(4, byCores, byMem));
  } else {
    base = Math.max(
      1,
      Math.min(
        4,
        capabilities.hardwareConcurrency,
        capabilities.deviceMemoryGb >= 8 ? 4 : 2,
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
  if (executionMode === 'wasm-st') {
    return 1;
  }
  if (executionMode === 'webgpu') {
    return Math.max(1, Math.min(2, capabilities.hardwareConcurrency));
  }
  return Math.max(1, Math.floor(capabilities.hardwareConcurrency / Math.max(1, poolSize)));
}

export class BackgroundRemovalPool {
  private readonly capabilities: RuntimeCapabilities;
  private readonly slots: WorkerSlot[] = [];
  private readonly waiters: Array<() => void> = [];
  private nextSlotId = 1;
  private maxWorkersCap: number;
  private preferredPoolOverride?: number;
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
    const model: ModelVariant = qualityToModel(quality);
    const mode: ExecutionMode = this.capabilities.webgpu
      ? 'webgpu'
      : this.capabilities.crossOriginIsolated && this.capabilities.hardwareConcurrency > 1
        ? 'wasm-mt'
        : 'wasm-st';

    await preloadModelAssets(model, mode === 'webgpu', onProgress);

    // Pre-initialize one worker so the first user image starts inference immediately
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
  }

  async processImage(
    file: File,
    quality: QualityMode,
    callbacks: PoolProcessCallbacks,
  ): Promise<PoolProcessResult> {
    const chain = buildFallbackChain(quality, this.capabilities);
    const primaryModel = qualityToModel(quality);

    // Ensure model assets are cached once before parallel workers fetch them
    await preloadModelAssets(primaryModel, this.capabilities.webgpu);

    const { result, step, usedFallback } = await runWithFallbackChain(
      chain,
      async (fallbackStep) => {
        if (fallbackStep.model !== primaryModel) {
          await preloadModelAssets(fallbackStep.model, false);
        }
        callbacks.onModeActive?.(fallbackStep.executionMode, fallbackStep.label);
        return await this.runStepInWorker(file, fallbackStep, callbacks.onProgress);
      },
      {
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
    return new Promise<void>((resolve, reject) => {
      const handleMessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        if (msg.type === 'init-done' && msg.requestId === requestId) {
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
  ): Promise<{
    resultBlob: Blob;
    thumbnailBlob: Blob;
    width: number;
    height: number;
    durationMs: number;
  }> {
    const limit = this.getEffectivePoolSize(step.executionMode);
    const numThreads = computeWorkerThreads(
      this.capabilities,
      step.executionMode,
      limit,
    );
    const key = `${step.executionMode}:${step.model}`;
    const slot = await this.acquireSlot(key, step.executionMode, numThreads);
    const jobId = crypto.randomUUID();

    try {
      return await new Promise((resolve, reject) => {
        slot.activeJobReject = reject;

        const handleMessage = (event: MessageEvent<WorkerResponse>) => {
          const msg = event.data;
          if (!('jobId' in msg) || msg.jobId !== jobId) {
            return;
          }
          if (msg.type === 'progress') {
            onProgress(msg.progress);
            return;
          }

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
