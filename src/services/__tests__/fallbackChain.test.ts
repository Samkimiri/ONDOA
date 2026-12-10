import { describe, expect, it, vi } from 'vitest';
import {
  ImageDecodeError,
  buildFallbackChain,
  isDecodeError,
  isMemoryPressureError,
  runWithFallbackChain,
} from '../fallbackChain';

describe('buildFallbackChain', () => {
  it('builds WebGPU -> WASM-MT -> WASM-ST -> smaller model -> low-mem -> tiled for Best quality', () => {
    const chain = buildFallbackChain('best', {
      webgpu: true,
      crossOriginIsolated: true,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
    });

    expect(chain.map((s) => `${s.executionMode}:${s.model}:${s.maxInputDim}:${s.tiled}`)).toEqual([
      'webgpu:isnet_fp16:1024:false',
      'wasm-mt:isnet_fp16:1024:false',
      'wasm-st:isnet_fp16:1024:false',
      'wasm-st:isnet_quint8:1024:false',
      'wasm-st:isnet_quint8:512:false',
      'wasm-st:isnet_quint8:512:true',
    ]);
  });

  it('skips WebGPU and WASM-MT when unavailable and skips duplicate compact model in Fast mode', () => {
    const chain = buildFallbackChain('fast', {
      webgpu: false,
      crossOriginIsolated: false,
      hardwareConcurrency: 2,
      deviceMemoryGb: 4,
    });

    expect(chain.map((s) => `${s.executionMode}:${s.model}:${s.maxInputDim}:${s.tiled}`)).toEqual([
      'wasm-st:isnet_quint8:1024:false',
      'wasm-st:isnet_quint8:512:false',
      'wasm-st:isnet_quint8:512:true',
    ]);
  });
});

describe('runWithFallbackChain', () => {
  it('falls back automatically until a tier succeeds', async () => {
    const chain = buildFallbackChain('best', {
      webgpu: true,
      crossOriginIsolated: true,
      hardwareConcurrency: 4,
      deviceMemoryGb: 8,
    });

    const onStepFallback = vi.fn();
    const onMemoryPressure = vi.fn();

    const outcome = await runWithFallbackChain(
      chain,
      async (step) => {
        if (step.executionMode === 'webgpu') {
          throw new Error('WebGPU device lost');
        }
        if (step.executionMode === 'wasm-mt') {
          throw new Error('Out of memory allocating WASM heap');
        }
        return `ok:${step.executionMode}`;
      },
      { onStepFallback, onMemoryPressure },
    );

    expect(outcome.result).toBe('ok:wasm-st');
    expect(outcome.usedFallback).toBe(true);
    expect(outcome.step.executionMode).toBe('wasm-st');
    expect(onStepFallback).toHaveBeenCalledTimes(2);
    expect(onMemoryPressure).toHaveBeenCalledTimes(2);
  });

  it('never retries ImageDecodeError across fallback tiers', async () => {
    const chain = buildFallbackChain('best', {
      webgpu: true,
      crossOriginIsolated: true,
      hardwareConcurrency: 4,
      deviceMemoryGb: 8,
    });

    const attempt = vi.fn(async () => {
      throw new ImageDecodeError('Browser could not decode "bad.png"');
    });

    await expect(runWithFallbackChain(chain, attempt)).rejects.toThrow(
      'Browser could not decode "bad.png"',
    );
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it('classifies decode and memory errors accurately', () => {
    expect(isDecodeError(new ImageDecodeError('bad'))).toBe(true);
    expect(isDecodeError(new Error('Could not decode image'))).toBe(true);
    expect(isDecodeError(new Error('WebGPU adapter unavailable'))).toBe(false);

    expect(isMemoryPressureError(new Error('Out of memory'))).toBe(true);
    expect(isMemoryPressureError(new RangeError('Array buffer allocation failed'))).toBe(true);
    expect(isMemoryPressureError(new Error('Network timeout'))).toBe(false);
  });
});
