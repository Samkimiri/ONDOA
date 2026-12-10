import { describe, expect, it } from 'vitest';
import {
  MAX_CANVAS_DIM,
  MAX_CANVAS_PIXELS,
  computeSafeOutputDimensions,
  computeScaledDimensions,
  computeStripRanges,
  computeTileGrid,
} from '../largeImageMath';
import { shouldSpillToIndexedDb } from '../resultStore';

describe('computeScaledDimensions', () => {
  it('preserves dimensions already within maxDim and scales down oversized images proportionally', () => {
    expect(computeScaledDimensions(800, 600, 1024)).toEqual({ width: 800, height: 600 });
    expect(computeScaledDimensions(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 });
    expect(computeScaledDimensions(2000, 4000, 512)).toEqual({ width: 256, height: 512 });
  });
});

describe('computeSafeOutputDimensions', () => {
  it('keeps standard 12 MP and 35 MP images at full original resolution', () => {
    expect(computeSafeOutputDimensions(4000, 3000)).toEqual({ width: 4000, height: 3000 });
    expect(computeSafeOutputDimensions(6100, 5800)).toEqual({ width: 6100, height: 5800 });
  });

  it('caps ultra-massive canvases cleanly within browser pixel and dimension bounds', () => {
    const capped = computeSafeOutputDimensions(20000, 10000);
    expect(capped.width).toBeLessThanOrEqual(MAX_CANVAS_DIM);
    expect(capped.width * capped.height).toBeLessThanOrEqual(MAX_CANVAS_PIXELS);
  });
});

describe('computeTileGrid & computeStripRanges', () => {
  it('generates overlapping 2x2 tiles covering the full image extent', () => {
    const tiles = computeTileGrid(4000, 3000, 2, 2, 0.12);
    expect(tiles).toHaveLength(4);
    expect(tiles[0].x).toBe(0);
    expect(tiles[0].y).toBe(0);
    expect(tiles[0].x + tiles[0].width).toBeGreaterThan(2000);
    expect(tiles[3].x + tiles[3].width).toBe(4000);
    expect(tiles[3].y + tiles[3].height).toBe(3000);
  });

  it('partitions tall images into contiguous vertical strips', () => {
    const strips = computeStripRanges(5000, 2000);
    expect(strips).toEqual([
      { y: 0, height: 2000 },
      { y: 2000, height: 2000 },
      { y: 4000, height: 1000 },
    ]);
  });
});

describe('shouldSpillToIndexedDb', () => {
  it('triggers IndexedDB spillover for large batches or high estimated blob memory', () => {
    expect(shouldSpillToIndexedDb(5, 8 * 1024 * 1024)).toBe(false);
    expect(shouldSpillToIndexedDb(13, 2 * 1024 * 1024)).toBe(true);
    expect(shouldSpillToIndexedDb(2, 70 * 1024 * 1024)).toBe(true);
  });
});
