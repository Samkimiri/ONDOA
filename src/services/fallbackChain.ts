import type {
  FallbackStep,
  ModelVariant,
  QualityMode,
  RuntimeCapabilities,
} from '../types/image';

export class ImageDecodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImageDecodeError';
  }
}

export function isDecodeError(error: unknown): boolean {
  if (error instanceof ImageDecodeError) {
    return true;
  }
  if (error instanceof Error) {
    if (error.name === 'ImageDecodeError') {
      return true;
    }
    const lower = error.message.toLowerCase();
    return (
      lower.includes('could not be decoded') ||
      lower.includes('cannot decode') ||
      lower.includes('could not decode') ||
      lower.includes('image decode failed') ||
      lower.includes('empty (0 b)')
    );
  }
  return false;
}

export function isMemoryPressureError(error: unknown): boolean {
  if (error instanceof Error) {
    const lower = error.message.toLowerCase();
    return (
      lower.includes('out of memory') ||
      lower.includes('oom') ||
      lower.includes('memory') ||
      lower.includes('allocation') ||
      lower.includes('worker crashed') ||
      lower.includes('terminated') ||
      lower.includes('device lost') ||
      error.name === 'RangeError'
    );
  }
  return false;
}

export function qualityToModel(quality: QualityMode): ModelVariant {
  return quality === 'best' ? 'isnet_fp16' : 'isnet_quint8';
}

export function buildFallbackChain(
  quality: QualityMode,
  capabilities: RuntimeCapabilities,
): FallbackStep[] {
  const primaryModel = qualityToModel(quality);
  const steps: FallbackStep[] = [];

  if (capabilities.webgpu) {
    steps.push({
      device: 'gpu',
      executionMode: 'webgpu',
      model: primaryModel,
      maxInputDim: 1024,
      tiled: false,
      label: 'WebGPU',
    });
  }

  if (capabilities.crossOriginIsolated && capabilities.hardwareConcurrency > 1) {
    steps.push({
      device: 'cpu',
      executionMode: 'wasm-mt',
      model: primaryModel,
      maxInputDim: 1024,
      tiled: false,
      label: 'WASM (Multi-thread)',
    });
  }

  steps.push({
    device: 'cpu',
    executionMode: 'wasm-st',
    model: primaryModel,
    maxInputDim: 1024,
    tiled: false,
    label: 'WASM (Single-thread)',
  });

  if (primaryModel !== 'isnet_quint8') {
    steps.push({
      device: 'cpu',
      executionMode: 'wasm-st',
      model: 'isnet_quint8',
      maxInputDim: 1024,
      tiled: false,
      label: 'WASM (Compact model)',
    });
  }

  steps.push({
    device: 'cpu',
    executionMode: 'wasm-st',
    model: 'isnet_quint8',
    maxInputDim: 512,
    tiled: false,
    label: 'WASM (Low-memory scale)',
  });

  steps.push({
    device: 'cpu',
    executionMode: 'wasm-st',
    model: 'isnet_quint8',
    maxInputDim: 512,
    tiled: true,
    label: 'WASM (Tiled low-memory)',
  });

  return steps;
}

export interface FallbackRunHooks {
  onStepFallback?: (
    failedStep: FallbackStep,
    nextStep: FallbackStep,
    error: unknown,
  ) => void;
  onMemoryPressure?: (error: unknown) => void;
}

export interface FallbackRunResult<T> {
  result: T;
  step: FallbackStep;
  usedFallback: boolean;
}

export async function runWithFallbackChain<T>(
  steps: readonly FallbackStep[],
  attempt: (step: FallbackStep, index: number) => Promise<T>,
  hooks?: FallbackRunHooks,
): Promise<FallbackRunResult<T>> {
  if (steps.length === 0) {
    throw new Error('Fallback chain is empty.');
  }

  let lastError: unknown;

  for (let i = 0; i < steps.length; i += 1) {
    const step = steps[i];
    try {
      const result = await attempt(step, i);
      return {
        result,
        step,
        usedFallback: i > 0,
      };
    } catch (error) {
      lastError = error;

      // Never retry an undecodable file across inference backends
      if (isDecodeError(error)) {
        throw error;
      }

      if (isMemoryPressureError(error)) {
        hooks?.onMemoryPressure?.(error);
      }

      if (i + 1 < steps.length) {
        hooks?.onStepFallback?.(step, steps[i + 1], error);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Background removal failed across all fallback tiers.');
}
