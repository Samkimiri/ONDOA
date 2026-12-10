import type { BatchStats, ImageItem } from '../types/image';

export function updateAverageDuration(
  currentAvgMs: number | null,
  sampleMs: number,
): number {
  const clamped = Math.max(50, sampleMs);
  if (currentAvgMs === null) {
    return clamped;
  }
  return Math.round(currentAvgMs * 0.7 + clamped * 0.3);
}

export function pickNextQueuedIds(
  items: readonly ImageItem[],
  activeCount: number,
  concurrencyLimit: number,
  paused: boolean,
): string[] {
  if (paused) {
    return [];
  }
  const availableSlots = Math.max(0, concurrencyLimit - activeCount);
  if (availableSlots === 0) {
    return [];
  }

  const ids: string[] = [];
  for (const item of items) {
    if (item.status === 'queued') {
      ids.push(item.id);
      if (ids.length >= availableSlots) {
        break;
      }
    }
  }
  return ids;
}

export function computeBatchStats(
  items: readonly ImageItem[],
  avgMsPerImage: number | null,
  concurrency: number,
  batchStartedAt: number | null,
  nowMs: number = Date.now(),
): BatchStats {
  let completed = 0;
  let failed = 0;
  let queued = 0;
  let processing = 0;
  let cancelled = 0;

  for (const item of items) {
    switch (item.status) {
      case 'done':
        completed += 1;
        break;
      case 'error':
        failed += 1;
        break;
      case 'queued':
        queued += 1;
        break;
      case 'processing':
        processing += 1;
        break;
      case 'cancelled':
        cancelled += 1;
        break;
    }
  }

  const remaining = queued + processing;
  const effectiveConcurrency = Math.max(1, concurrency);
  const etaMs =
    remaining > 0 && avgMsPerImage !== null
      ? Math.round((remaining * avgMsPerImage) / effectiveConcurrency)
      : null;

  const elapsedMs =
    batchStartedAt !== null ? Math.max(0, nowMs - batchStartedAt) : 0;

  return {
    total: items.length,
    completed,
    failed,
    queued,
    processing,
    cancelled,
    elapsedMs,
    etaMs,
    avgMsPerImage,
  };
}

export function formatDurationCompact(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms <= 0) {
    return '';
  }
  const totalSeconds = Math.ceil(ms / 1000);
  if (totalSeconds < 60) {
    return `~${totalSeconds}s left`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return seconds > 0 ? `~${minutes}m ${seconds}s left` : `~${minutes}m left`;
}
