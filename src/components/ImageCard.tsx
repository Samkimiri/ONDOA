import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import type { BackgroundOption, ImageItem } from '../types/image';
import { composeResultBlob, triggerBlobDownload } from '../utils/canvasCompose';
import { buildDownloadFilename } from '../utils/downloadNaming';
import { formatFileSize } from '../utils/validation';
import { BackgroundControls } from './BackgroundControls';
import { ComparisonSlider } from './ComparisonSlider';
import { AlertCircleIcon, DownloadIcon, RefreshIcon, TrashIcon } from './Icons';
import { MotionButton } from './MotionButton';

interface ImageCardProps {
  item: ImageItem;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
  onBackgroundChange: (id: string, background: BackgroundOption) => void;
}

function getStatusBadge(item: ImageItem): { label: string; className: string } {
  switch (item.status) {
    case 'queued':
      return {
        label: 'Queued',
        className:
          'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
      };
    case 'processing':
      return {
        label:
          item.progress?.stage === 'downloading' ? 'Downloading model' : 'Processing',
        className:
          'bg-teal-50 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300',
      };
    case 'done':
      return {
        label: 'Ready',
        className:
          'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
      };
    case 'error':
      return {
        label: 'Failed',
        className:
          'bg-rose-50 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
      };
  }
}

export function ImageCard({
  item,
  onRemove,
  onRetry,
  onBackgroundChange,
}: ImageCardProps) {
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const statusBadge = getStatusBadge(item);

  const handleDownload = async () => {
    if (!item.resultBlob || isDownloading) {
      return;
    }
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const outputBlob = await composeResultBlob(item.resultBlob, item.background);
      triggerBlobDownload(outputBlob, buildDownloadFilename(item.name));
    } catch (error) {
      setDownloadError(
        error instanceof Error ? error.message : 'Failed to prepare PNG download.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const progressPercent = item.progress?.percent ?? null;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 12, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.24, ease: 'easeOut' }}
      className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      {/* Card Header */}
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-white">
              {item.name}
            </h3>
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${statusBadge.className}`}
            >
              {statusBadge.label}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {formatFileSize(item.size)}
            {item.width && item.height ? ` · ${item.width} × ${item.height} px` : ''}
          </p>
        </div>

        <MotionButton
          variant="ghost"
          size="sm"
          onClick={() => onRemove(item.id)}
          aria-label={`Remove ${item.name}`}
          title="Remove image"
        >
          <TrashIcon className="h-4 w-4" />
          <span className="sr-only sm:not-sr-only">Remove</span>
        </MotionButton>
      </div>

      {/* Card Body with soft transition to result */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        <AnimatePresence mode="wait">
          {item.status === 'done' && item.resultUrl ? (
            <motion.div
              key="done"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.25, ease: 'easeOut' }}
              className="flex flex-col gap-3"
            >
              <ComparisonSlider
                originalUrl={item.originalUrl}
                resultUrl={item.resultUrl}
                fileName={item.name}
                background={item.background}
                width={item.width}
                height={item.height}
              />

              <BackgroundControls
                imageName={item.name}
                background={item.background}
                onChange={(nextBg) => onBackgroundChange(item.id, nextBg)}
              />

              {downloadError && (
                <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                  {downloadError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <MotionButton
                  variant="ghost"
                  size="sm"
                  onClick={() => onRetry(item.id)}
                  aria-label={`Reprocess ${item.name}`}
                >
                  <RefreshIcon className="h-3.5 w-3.5" />
                  <span>Re-run</span>
                </MotionButton>

                <MotionButton
                  variant="primary"
                  size="sm"
                  disabled={isDownloading}
                  onClick={handleDownload}
                >
                  <DownloadIcon className="h-4 w-4" />
                  <span>
                    {isDownloading
                      ? 'Preparing PNG...'
                      : item.width && item.height
                        ? `Download PNG (${item.width}×${item.height})`
                        : 'Download PNG'}
                  </span>
                </MotionButton>
              </div>
            </motion.div>
          ) : item.status === 'error' ? (
            <motion.div
              key="error"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="flex flex-col items-center justify-center rounded-xl border border-rose-200 bg-rose-50/70 px-5 py-8 text-center dark:border-rose-900/60 dark:bg-rose-950/30"
            >
              <AlertCircleIcon className="h-8 w-8 text-rose-600 dark:text-rose-400" />
              <p className="mt-2.5 text-sm font-medium text-rose-900 dark:text-rose-200">
                Could not process this image
              </p>
              <p className="mt-1 max-w-sm text-xs text-rose-700 dark:text-rose-300">
                {item.error ?? 'An unexpected error occurred.'}
              </p>
              <div className="mt-4 flex items-center gap-2">
                <MotionButton
                  variant="primary"
                  size="sm"
                  onClick={() => onRetry(item.id)}
                >
                  <RefreshIcon className="h-3.5 w-3.5" />
                  <span>Retry</span>
                </MotionButton>
                <MotionButton
                  variant="danger"
                  size="sm"
                  onClick={() => onRemove(item.id)}
                >
                  <TrashIcon className="h-3.5 w-3.5" />
                  <span>Remove</span>
                </MotionButton>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="pending"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
              className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-800 dark:bg-slate-950"
            >
              <img
                src={item.originalUrl}
                alt={item.name}
                className="h-full w-full object-contain opacity-45 blur-[1px]"
              />

              <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-900/35 px-6 text-center backdrop-blur-[2px]">
                {item.status === 'queued' ? (
                  <div className="rounded-xl bg-white/95 px-4 py-2.5 shadow-sm dark:bg-slate-900/95">
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      Waiting in queue...
                    </p>
                  </div>
                ) : (
                  <div className="w-full max-w-xs rounded-xl bg-white/95 p-4 shadow-md dark:bg-slate-900/95">
                    <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-800 dark:text-slate-100">
                      <span className="truncate">
                        {item.progress?.label ?? 'Removing background...'}
                      </span>
                      {progressPercent !== null && (
                        <span className="shrink-0 tabular-nums text-teal-700 dark:text-teal-400">
                          {progressPercent}%
                        </span>
                      )}
                    </div>

                    <div
                      role="progressbar"
                      aria-label={`Processing progress for ${item.name}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={progressPercent ?? undefined}
                      className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
                    >
                      {progressPercent !== null ? (
                        <motion.div
                          className="h-full w-full bg-teal-600 dark:bg-teal-400"
                          style={{ transformOrigin: 'left' }}
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: progressPercent / 100 }}
                          transition={{ duration: 0.2, ease: 'easeOut' }}
                        />
                      ) : (
                        <div className="h-full w-full animate-pulse bg-teal-600/60 dark:bg-teal-400/60" />
                      )}
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.article>
  );
}
