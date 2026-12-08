import { useState } from 'react';
import type { ImageItem } from '../types/image';
import { downloadAllAsZip } from '../utils/canvasCompose';
import { ArchiveIcon, TrashIcon } from './Icons';
import { MotionButton } from './MotionButton';

interface BatchToolbarProps {
  items: readonly ImageItem[];
  onClearAll: () => void;
}

export function BatchToolbar({ items, onClearAll }: BatchToolbarProps) {
  const [isZipping, setIsZipping] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);

  if (items.length === 0) {
    return null;
  }

  const readyCount = items.filter(
    (item) => item.status === 'done' && item.resultBlob !== null,
  ).length;
  const activeCount = items.filter(
    (item) => item.status === 'queued' || item.status === 'processing',
  ).length;
  const failedCount = items.filter((item) => item.status === 'error').length;

  const handleDownloadAll = async () => {
    if (readyCount === 0 || isZipping) {
      return;
    }
    setIsZipping(true);
    setZipError(null);
    try {
      await downloadAllAsZip(items);
    } catch (error) {
      setZipError(
        error instanceof Error ? error.message : 'Failed to create ZIP archive.',
      );
    } finally {
      setIsZipping(false);
    }
  };

  return (
    <section
      aria-label="Batch actions"
      className="flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm text-slate-700 dark:text-slate-300">
          <span className="font-semibold text-slate-900 dark:text-white">
            {readyCount} of {items.length} ready
          </span>
          {activeCount > 0 && (
            <span className="ml-2 text-xs text-teal-700 dark:text-teal-400">
              · {activeCount} in queue
            </span>
          )}
          {failedCount > 0 && (
            <span className="ml-2 text-xs text-rose-600 dark:text-rose-400">
              · {failedCount} failed
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
            disabled={readyCount === 0 || isZipping}
          >
            <ArchiveIcon className="h-4 w-4" />
            <span>
              {isZipping ? 'Creating ZIP...' : `Download all (${readyCount})`}
            </span>
          </MotionButton>
        </div>
      </div>

      {zipError && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
          {zipError}
        </p>
      )}
    </section>
  );
}
