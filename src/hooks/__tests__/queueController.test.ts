import { describe, expect, it } from 'vitest';
import type { ImageItem, ImageStatus } from '../../types/image';
import {
  computeBatchStats,
  formatDurationCompact,
  pickNextQueuedIds,
  updateAverageDuration,
} from '../queueController';

function makeItem(id: string, status: ImageStatus): ImageItem {
  return {
    id,
    file: new File(['x'], `${id}.png`, { type: 'image/png' }),
    name: `${id}.png`,
    size: 1024,
    originalUrl: null,
    thumbnailUrl: null,
    resultBlob: null,
    resultUrl: null,
    resultStorageKey: null,
    width: null,
    height: null,
    status,
    progress: null,
    error: null,
    background: { type: 'transparent' },
    executionMode: null,
    fallbackLabel: null,
    processingMs: null,
  };
}

describe('pickNextQueuedIds', () => {
  it('picks up to available concurrency slots and returns none when paused', () => {
    const items = [
      makeItem('1', 'done'),
      makeItem('2', 'processing'),
      makeItem('3', 'queued'),
      makeItem('4', 'queued'),
      makeItem('5', 'queued'),
    ];

    expect(pickNextQueuedIds(items, 1, 3, false)).toEqual(['3', '4']);
    expect(pickNextQueuedIds(items, 1, 3, true)).toEqual([]);
    expect(pickNextQueuedIds(items, 3, 3, false)).toEqual([]);
  });
});

describe('computeBatchStats & ETA', () => {
  it('counts statuses independently (isolating errors) and estimates remaining time', () => {
    const items = [
      makeItem('1', 'done'),
      makeItem('2', 'error'),
      makeItem('3', 'processing'),
      makeItem('4', 'queued'),
      makeItem('5', 'cancelled'),
    ];

    const stats = computeBatchStats(items, 2000, 2, 1000, 5000);
    expect(stats.total).toBe(5);
    expect(stats.completed).toBe(1);
    expect(stats.failed).toBe(1);
    expect(stats.processing).toBe(1);
    expect(stats.queued).toBe(1);
    expect(stats.cancelled).toBe(1);
    expect(stats.elapsedMs).toBe(4000);
    // 2 remaining * 2000ms / 2 workers = 2000ms
    expect(stats.etaMs).toBe(2000);
  });

  it('updates moving average and formats compact durations', () => {
    const first = updateAverageDuration(null, 1000);
    expect(first).toBe(1000);
    expect(updateAverageDuration(first, 2000)).toBe(1300);

    expect(formatDurationCompact(null)).toBe('');
    expect(formatDurationCompact(4500)).toBe('~5s left');
    expect(formatDurationCompact(75000)).toBe('~1m 15s left');
  });
});
