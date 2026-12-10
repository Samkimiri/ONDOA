import { motion } from 'motion/react';
import { useState } from 'react';
import { formatDurationCompact } from '../hooks/queueController';
import type { BatchStats, ImageItem } from '../types/image';
import { streamDownloadAllAsZip, type ZipStreamProgress } from '../utils/streamingZip';
import {
  ArchiveIcon,
  PauseIcon,
  PlayIcon,
  StopIcon,
  TrashIcon,
} from './Icons';
import { MotionButton } from './MotionButton';

interface BatchToolbarProps {
  items: readonly ImageItem[];
  batchStats: BatchStats;
  isPaused: boolean;
  concurrency: number;
  onPause: () => void;
  onResume: () => void;
  onCancel: () => void;
  onClearAll: () => void;
  resolveResultBlob: (item: ImageItem) => Promise<Blob | null>;
}

export function BatchToolbar({
  items,
  batchStats,
  isPaused,
  concurrency,
  onPause,
  onResume,
  onCancel,
  onClearAll,
  resolveResultBlob,
}: BatchToolbarProps) {
  const [isZipping, setIsZipping] = useState(false);
  const [zipProgress, setZipProgress] = useState<ZipStreamProgress | null>(null);
  const [zipError, setZipError] = useState<string | null>(null);

  if (items.length === 0) {
    return null;
  }

  const activeCount = batchStats.queued + batchStats.processing;
  const finishedCount =
    batchStats.completed + batchStats.failed + batchStats.cancelled;
  const overallFraction =
    batchStats.total > 0 ? Math.min(1, finishedCount / batchStats.total) : 0;
  const overallPercent = Math.round(overallFraction * 100);
  const etaText = formatDurationCompact(batchStats.etaMs);

  const handleDownloadAll = async () => {
    if (batchStats.completed === 0 || isZipping) {
      return;
    }
    setIsZipping(true);
    setZipProgress({ completed: 0, total: batchStats.completed });
    setZipError(null);
    try {
      await streamDownloadAllAsZip(items, resolveResultBlob, (progress) => {
        setZipProgress(progress);
      });
    } catch (error) {
      setZipError(
        error instanceof Error ? error.message : 'Failed to create ZIP archive.',
      );
    } finally {
      setIsZipping(false);
      setZipProgress(null);
    }
  };

  return (
    <section
      aria-label="Batch actions"
      className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-white">
            {batchStats.completed} of {batchStats.total} ready
          </span>
          {activeCount > 0 && (
            <span className="text-xs text-teal-700 dark:text-teal-400">
              {isPaused
                ? `Paused · ${activeCount} left`
                : `${batchStats.processing} active (${concurrency}w) · ${batchStats.queued} queued`}
            </span>
          )}
          {etaText && !isPaused && activeCount > 0 && (
            <span className="text-xs font-medium text-slate-500 tabular-nums dark:text-slate-400">
              {etaText}
            </span>
          )}
          {batchStats.failed > 0 && (
            <span className="text-xs text-rose-600 dark:text-rose-400">
              · {batchStats.failed} failed
            </span>
          )}
          {batchStats.cancelled > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              · {batchStats.cancelled} cancelled
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeCount > 0 && (
            <>
              {isPaused ? (
                <MotionButton variant="secondary" size="sm" onClick={onResume}>
                  <PlayIcon className="h-3.5 w-3.5" />
                  <span>Resume</span>
                </MotionButton>
              ) : (
                <MotionButton variant="secondary" size="sm" onClick={onPause}>
                  <PauseIcon className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </MotionButton>
              )}

              <MotionButton variant="danger" size="sm" onClick={onCancel}>
                <StopIcon className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </MotionButton>
            </>
          )}

          <MotionButton
            variant="secondary"
            size="sm"
            onClick={onClearAll}
            disabled={isZipping}
          >
            <TrashIcon className="h-4 w-4" />
            <span>Clear all</span>
          </MotionButton>

          <MotionButton
            variant="primary"
            size="sm"
            onClick={handleDownloadAll}
            disabled={batchStats.completed === 0 || isZipping}
          >
            <ArchiveIcon className="h-4 w-4" />
            <span>
              {isZipping && zipProgress
                ? `Zipping ${zipProgress.completed}/${zipProgress.total}...`
                : `Download all (${batchStats.completed})`}
            </span>
          </MotionButton>
        </div>
      </div>

      {batchStats.total > 1 && (
        <div
          role="progressbar"
          aria-label="Total batch progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={overallPercent}
          className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        >
          <motion.div
            className="h-full w-full bg-teal-600 dark:bg-teal-400"
            style={{ transformOrigin: 'left' }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: overallFraction }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
          />
        </div>
      )}

      {zipError && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {zipError}
        </p>
      )}
    </section>
  );
}
