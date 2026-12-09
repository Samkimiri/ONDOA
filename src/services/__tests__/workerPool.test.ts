import { describe, expect, it } from 'vitest';
import {
  BackgroundRemovalPool,
  computePoolSize,
  computeWorkerThreads,
} from '../workerPool';

describe('computePoolSize', () => {
  it('caps workers to 1 on low-memory devices (<= 2 GB)', () => {
    const caps = {
      webgpu: true,
      crossOriginIsolated: true,
      hardwareConcurrency: 8,
      deviceMemoryGb: 2,
    };

    expect(computePoolSize(caps, 'webgpu')).toBe(1);
    expect(computePoolSize(caps, 'wasm-mt')).toBe(1);
    expect(computePoolSize(caps, 'wasm-st')).toBe(1);
  });

  it('scales up safely based on hardwareConcurrency and deviceMemory', () => {
    const highEnd = {
      webgpu: true,
      crossOriginIsolated: true,
      hardwareConcurrency: 12,
      deviceMemoryGb: 8,
    };

    expect(computePoolSize(highEnd, 'webgpu')).toBe(2);
    expect(computePoolSize(highEnd, 'wasm-mt')).toBe(4);
    expect(computePoolSize(highEnd, 'wasm-st')).toBe(4);

    const midTier = {
      webgpu: false,
      crossOriginIsolated: true,
      hardwareConcurrency: 4,
      deviceMemoryGb: 4,
    };
    expect(computePoolSize(midTier, 'wasm-mt')).toBe(2);
    expect(computePoolSize(midTier, 'wasm-mt', 1)).toBe(1);

    const fourCore8Gb = {
      webgpu: false,
      crossOriginIsolated: true,
      hardwareConcurrency: 4,
      deviceMemoryGb: 8,
    };
    expect(computePoolSize(fourCore8Gb, 'wasm-mt')).toBe(4);
  });
});

describe('computeWorkerThreads', () => {
  it('forces 1 thread for wasm-st and divides cores across pool for wasm-mt', () => {
    const caps = {
      webgpu: false,
      crossOriginIsolated: true,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
    };

    expect(computeWorkerThreads(caps, 'wasm-st', 4)).toBe(1);
    expect(computeWorkerThreads(caps, 'webgpu', 2)).toBe(1);
    expect(computeWorkerThreads(caps, 'wasm-mt', 4)).toBe(2);
    expect(computeWorkerThreads(caps, 'wasm-mt', 2)).toBe(4);
  });
});

describe('BackgroundRemovalPool pressure adaptation', () => {
  it('reduces worker pool concurrency down to a minimum of 1 on memory pressure', () => {
    const pool = new BackgroundRemovalPool({
      webgpu: false,
      crossOriginIsolated: true,
      hardwareConcurrency: 8,
      deviceMemoryGb: 8,
    });

    expect(pool.getCurrentConcurrency()).toBe(4);
    expect(pool.shrinkPoolOnPressure()).toBe(2);
    expect(pool.getCurrentConcurrency()).toBe(2);
    expect(pool.shrinkPoolOnPressure()).toBe(1);
    expect(pool.getCurrentConcurrency()).toBe(1);
    expect(pool.shrinkPoolOnPressure()).toBe(1);
  });
});
