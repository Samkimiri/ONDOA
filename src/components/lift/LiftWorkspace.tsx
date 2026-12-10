import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import { motion } from 'motion/react';
import {
  Component,
  type ErrorInfo,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { BatchStats, ImageItem } from '../../types/image';
import { composeResultBlob, triggerBlobDownload } from '../../utils/canvasCompose';
import { buildDownloadFilename } from '../../utils/downloadNaming';
import { BatchToolbar } from '../BatchToolbar';
import {
  AlertCircleIcon,
  DownloadIcon,
  ImageIcon,
  RefreshIcon,
  ShieldCheckIcon,
  TrashIcon,
  UploadIcon,
  XIcon,
} from '../Icons';
import { MotionButton } from '../MotionButton';
import { LiftScene } from './LiftScene';
import { StageTrack } from './StageTrack';
import {
  computeCompletedStages,
  deriveAutoStage,
  getStageMeta,
  type LiftStage,
} from './liftTypes';

interface LiftWorkspaceProps {
  items: readonly ImageItem[];
  validationErrors: readonly string[];
  isPaused: boolean;
  batchStats: BatchStats;
  concurrency: number;
  addFiles: (files: readonly File[]) => void;
  pauseQueue: () => void;
  resumeQueue: () => void;
  cancelQueue: () => void;
  removeItem: (id: string) => void;
  retryItem: (id: string) => void;
  resolveResultBlob: (item: ImageItem) => Promise<Blob | null>;
  clearAll: () => void;
  dismissErrors: () => void;
  skipAnimation: boolean;
  onToggleSkipAnimation: () => void;
  reducedMotion: boolean;
  lowPower: boolean;
  onFallbackToClassic: (reason: string) => void;
  onSwitchToClassic: () => void;
}

interface BoundaryProps {
  onError: (reason: string) => void;
  children: ReactNode;
}

interface BoundaryState {
  hasError: boolean;
}

class LiftSceneErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false };

  static getDerivedStateFromError(): BoundaryState {
    return { hasError: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    this.props.onError('3D canvas could not initialize on this device. Switched to Classic view.');
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName.toLowerCase();
  return (
    tag === 'input' ||
    tag === 'textarea' ||
    tag === 'select' ||
    target.isContentEditable
  );
}

function getFilmstripDotClass(item: ImageItem): string {
  switch (item.status) {
    case 'done':
      return 'bg-teal-400';
    case 'processing':
      return 'bg-teal-400 animate-pulse';
    case 'queued':
      return 'bg-slate-400';
    case 'error':
      return 'bg-rose-400';
    case 'cancelled':
      return 'bg-amber-400';
  }
}

export function LiftWorkspace({
  items,
  validationErrors,
  isPaused,
  batchStats,
  concurrency,
  addFiles,
  pauseQueue,
  resumeQueue,
  cancelQueue,
  removeItem,
  retryItem,
  resolveResultBlob,
  clearAll,
  dismissErrors,
  skipAnimation,
  onToggleSkipAnimation,
  reducedMotion,
  lowPower,
  onFallbackToClassic,
  onSwitchToClassic,
}: LiftWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [manualStage, setManualStage] = useState<{
    itemId: string;
    status: ImageItem['status'];
    stage: LiftStage;
  } | null>(null);
  const [peelDoneForId, setPeelDoneForId] = useState<string | null>(null);
  const [peelRunKey, setPeelRunKey] = useState(0);
  const [stepNotice, setStepNotice] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadErrorState, setDownloadErrorState] = useState<{
    itemId: string;
    message: string;
  } | null>(null);

  const activeItem = useMemo<ImageItem | null>(() => {
    if (items.length === 0) {
      return null;
    }
    if (selectedId) {
      const matched = items.find((entry) => entry.id === selectedId);
      if (matched) {
        return matched;
      }
    }
    return items[items.length - 1];
  }, [items, selectedId]);

  const activeItemId = activeItem?.id ?? null;
  const activeStatus = activeItem?.status ?? null;
  const downloadError =
    downloadErrorState && downloadErrorState.itemId === activeItemId
      ? downloadErrorState.message
      : null;

  const autoStage = deriveAutoStage(activeItem);
  const activeStage: LiftStage =
    manualStage &&
    manualStage.itemId === activeItemId &&
    manualStage.status === activeStatus
      ? manualStage.stage
      : autoStage;

  const peelComplete =
    activeItem !== null &&
    activeItem.status === 'done' &&
    (peelDoneForId === activeItem.id || skipAnimation || reducedMotion);

  const completedStages = useMemo(
    () => computeCompletedStages(activeItem, peelComplete),
    [activeItem, peelComplete],
  );

  const disableMotion = skipAnimation || reducedMotion;
  const stageMeta = getStageMeta(activeStage);

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const handleFilesSelected = useCallback(
    (files: File[]) => {
      if (files.length === 0) {
        return;
      }
      setSelectedId(null);
      setStepNotice(null);
      addFiles(files);
    },
    [addFiles],
  );

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (fileList && fileList.length > 0) {
      handleFilesSelected(Array.from(fileList));
    }
    event.target.value = '';
  };

  const handleDragEnter = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current += 1;
    if (event.dataTransfer.types.includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    dragCounterRef.current = 0;
    setIsDragging(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) {
      handleFilesSelected(dropped);
    }
  };

  const handleSelectStage = useCallback(
    (stage: LiftStage) => {
      if (!activeItemId || !activeStatus) {
        return;
      }
      setStepNotice(null);
      setManualStage({ itemId: activeItemId, status: activeStatus, stage });
      if (stage === 'peel') {
        setPeelDoneForId(null);
        setPeelRunKey((prev) => prev + 1);
      }
    },
    [activeItemId, activeStatus],
  );

  const handleReplayPeel = useCallback(() => {
    if (!activeItem || activeItem.status !== 'done') {
      return;
    }
    setManualStage({ itemId: activeItem.id, status: activeItem.status, stage: 'peel' });
    setPeelDoneForId(null);
    setPeelRunKey((prev) => prev + 1);
  }, [activeItem]);

  const handleDownloadActive = useCallback(async () => {
    if (!activeItem || activeItem.status !== 'done' || isDownloading) {
      return;
    }
    setIsDownloading(true);
    setDownloadErrorState(null);
    try {
      const rawBlob = await resolveResultBlob(activeItem);
      if (!rawBlob) {
        throw new Error('Processed image data is unavailable.');
      }
      const outputBlob = await composeResultBlob(rawBlob, activeItem.background);
      triggerBlobDownload(outputBlob, buildDownloadFilename(activeItem.name));
    } catch (error) {
      setDownloadErrorState({
        itemId: activeItem.id,
        message:
          error instanceof Error ? error.message : 'Failed to prepare PNG download.',
      });
    } finally {
      setIsDownloading(false);
    }
  }, [activeItem, isDownloading, resolveResultBlob]);

  // Keyboard shortcuts for The Lift
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target) || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        onToggleSkipAnimation();
      } else if (key === '1' && completedStages.has('drop')) {
        event.preventDefault();
        handleSelectStage('drop');
      } else if (key === '3' && completedStages.has('peel')) {
        event.preventDefault();
        handleSelectStage('peel');
      } else if (key === 'r' && activeItem) {
        if (activeItem.status === 'error' || activeItem.status === 'cancelled') {
          event.preventDefault();
          retryItem(activeItem.id);
        } else if (activeItem.status === 'done') {
          event.preventDefault();
          handleReplayPeel();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeItem,
    completedStages,
    handleReplayPeel,
    handleSelectStage,
    onToggleSkipAnimation,
    retryItem,
  ]);

  const handlePeelComplete = useCallback(() => {
    if (activeItemId) {
      setPeelDoneForId(activeItemId);
    }
  }, [activeItemId]);

  const handleWebGLLost = useCallback(() => {
    onFallbackToClassic('WebGL graphics context was interrupted. Switched to Classic view.');
  }, [onFallbackToClassic]);

  return (
    <motion.main
      initial={disableMotion ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: 'easeOut' }}
      className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-4 px-4 py-4 sm:gap-4 sm:px-6 sm:py-4"
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/avif,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.avif,.bmp,.gif"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Choose image files for The Lift"
      />

      {/* Studio Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="lift-heading text-lg font-bold tracking-tight text-white sm:text-xl">
            The Lift
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-500/40 bg-teal-950/60 px-2.5 py-0.5 text-xs font-medium text-teal-300">
            <span className="h-1.5 w-1.5 rounded-full bg-teal-400" />
            <span>
              Stage {stageMeta.index}/6 · {stageMeta.label}
            </span>
          </span>
          {activeItem && (
            <span className="max-w-[180px] truncate text-xs text-slate-400 sm:max-w-xs">
              {activeItem.name}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MotionButton
            studio
            variant="secondary"
            size="sm"
            onClick={openFilePicker}
            data-testid="lift-add-images"
          >
            <UploadIcon className="h-3.5 w-3.5 text-teal-400" />
            <span>{items.length > 0 ? 'Add images' : 'Choose images'}</span>
          </MotionButton>

          <MotionButton
            studio
            variant="secondary"
            size="sm"
            onClick={onToggleSkipAnimation}
            aria-pressed={skipAnimation}
            data-testid="skip-animation-toggle"
            className={
              skipAnimation
                ? 'border-teal-500/70 bg-teal-950/70 text-teal-200'
                : ''
            }
            title="Skip 3D animations (Shortcut: S)"
          >
            <span>{skipAnimation ? 'Animations skipped' : 'Skip animation'}</span>
          </MotionButton>

          {activeItem?.status === 'done' && (
            <>
              <MotionButton
                studio
                variant="ghost"
                size="sm"
                onClick={handleReplayPeel}
                disabled={disableMotion}
                title={
                  disableMotion
                    ? 'Disable Skip animation to replay Peel'
                    : 'Replay Peel animation (Shortcut: R)'
                }
              >
                <RefreshIcon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Replay peel</span>
              </MotionButton>

              <MotionButton
                studio
                variant="primary"
                size="sm"
                disabled={isDownloading}
                onClick={handleDownloadActive}
                data-testid="lift-download-png"
              >
                <DownloadIcon className="h-3.5 w-3.5" />
                <span>
                  {isDownloading
                    ? 'Preparing PNG...'
                    : activeItem.width && activeItem.height
                      ? `Download PNG (${activeItem.width}×${activeItem.height})`
                      : 'Download PNG'}
                </span>
              </MotionButton>
            </>
          )}
        </div>
      </div>

      {/* Validation & Step Notices */}
      {validationErrors.length > 0 && (
        <div
          role="alert"
          aria-live="polite"
          className="flex items-start justify-between gap-3 rounded-2xl border border-rose-900/70 bg-rose-950/45 px-4 py-3 text-sm text-rose-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <ul className="space-y-1 text-xs sm:text-sm">
              {validationErrors.map((err, index) => (
                <li key={`${err}-${index}`}>{err}</li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={dismissErrors}
            aria-label="Dismiss validation errors"
            className="cursor-pointer rounded-lg p-1 text-rose-300 hover:bg-rose-900/60"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {downloadError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-900/70 bg-rose-950/45 px-4 py-2.5 text-xs text-rose-200 sm:text-sm"
        >
          <span>{downloadError}</span>
          <button
            type="button"
            onClick={() => setDownloadErrorState(null)}
            aria-label="Dismiss download error"
            className="cursor-pointer rounded-lg p-1 text-rose-300 hover:bg-rose-900/60"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {stepNotice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-teal-800/70 bg-teal-950/40 px-4 py-2.5 text-xs text-teal-200"
        >
          <span>{stepNotice}</span>
          <button
            type="button"
            onClick={() => setStepNotice(null)}
            aria-label="Dismiss stage notice"
            className="cursor-pointer rounded-lg p-1 text-teal-300 hover:bg-teal-900/50"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* 3D Studio Viewport */}
      <section
        aria-label="The Lift 3D viewport"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`lift-grid-backdrop relative h-[330px] w-full overflow-hidden rounded-3xl border transition-colors sm:h-[390px] ${
          isDragging
            ? 'border-teal-400 shadow-[0_0_32px_rgba(20,184,166,0.28)]'
            : 'border-slate-800/90'
        }`}
      >
        <LiftSceneErrorBoundary onError={onFallbackToClassic}>
          <LiftScene
            activeItem={activeItem}
            stage={activeStage}
            peelRunKey={peelRunKey}
            disableMotion={disableMotion}
            lowPower={lowPower}
            resolveResultBlob={resolveResultBlob}
            onPeelComplete={handlePeelComplete}
            onWebGLLost={handleWebGLLost}
          />
        </LiftSceneErrorBoundary>

        {/* Empty State Overlay */}
        {!activeItem && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <div className="pointer-events-auto max-w-md rounded-2xl border border-slate-800/90 bg-[#0a0b0d]/85 p-6 backdrop-blur-md">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-teal-500/30 bg-teal-950/70 text-teal-400">
                <UploadIcon className="h-6 w-6" />
              </div>
              <h3 className="lift-heading text-base font-bold text-white sm:text-lg">
                Drop a photo into The Lift
              </h3>
              <p className="mt-1.5 text-xs text-slate-400 sm:text-sm">
                Drag and drop JPG, PNG, WebP, AVIF, BMP, or GIF files here — or paste
                with Ctrl+V / Cmd+V.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <MotionButton studio variant="primary" size="md" onClick={openFilePicker}>
                  <UploadIcon className="h-4 w-4" />
                  <span>Choose images</span>
                </MotionButton>
                <MotionButton
                  studio
                  variant="ghost"
                  size="sm"
                  onClick={onSwitchToClassic}
                >
                  <span>Classic view</span>
                </MotionButton>
              </div>
              <p className="mt-4 inline-flex items-center gap-1.5 text-[11px] text-slate-400">
                <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0 text-teal-400" />
                <span>100% local in your browser — images never leave your device.</span>
              </p>
            </div>
          </div>
        )}

        {/* Drag-over visual cue when an image is already loaded */}
        {activeItem && isDragging && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0a0b0d]/70 backdrop-blur-xs">
            <div className="rounded-2xl border border-teal-400 bg-slate-950/90 px-6 py-4 text-center">
              <p className="lift-heading text-sm font-semibold text-teal-300 sm:text-base">
                Drop to add images to The Lift
              </p>
            </div>
          </div>
        )}

        {/* Active Scan Progress Overlay */}
        {activeItem &&
          (activeItem.status === 'queued' || activeItem.status === 'processing') && (
            <div className="pointer-events-none absolute right-4 bottom-4 left-4 flex justify-center">
              <div className="w-full max-w-sm rounded-2xl border border-teal-500/35 bg-[#0a0b0d]/90 px-4 py-3 backdrop-blur-md">
                <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-100">
                  <span className="truncate">
                    {activeItem.status === 'queued'
                      ? 'Waiting in queue...'
                      : activeItem.progress?.label ?? 'Scanning subject...'}
                  </span>
                  {activeItem.progress?.percent !== null &&
                    activeItem.progress?.percent !== undefined && (
                      <span className="shrink-0 tabular-nums text-teal-400">
                        {activeItem.progress.percent}%
                      </span>
                    )}
                </div>
                <div
                  role="progressbar"
                  aria-label={`Scanning progress for ${activeItem.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={activeItem.progress?.percent ?? undefined}
                  className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800"
                >
                  {activeItem.progress?.percent !== null &&
                  activeItem.progress?.percent !== undefined ? (
                    <div
                      className="h-full bg-teal-400 transition-all duration-200"
                      style={{ width: `${activeItem.progress.percent}%` }}
                    />
                  ) : (
                    <div className="h-full w-1/2 animate-pulse bg-teal-400/75" />
                  )}
                </div>
              </div>
            </div>
          )}

        {/* Clear Error / Cancelled Overlay (Scan stops immediately) */}
        {activeItem &&
          (activeItem.status === 'error' || activeItem.status === 'cancelled') && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#0a0b0d]/75 px-4 backdrop-blur-xs">
              <div className="w-full max-w-sm rounded-2xl border border-rose-800/70 bg-slate-950/95 p-5 text-center">
                <AlertCircleIcon className="mx-auto h-7 w-7 text-rose-400" />
                <h3 className="lift-heading mt-2 text-sm font-semibold text-white">
                  {activeItem.status === 'cancelled'
                    ? 'Processing cancelled'
                    : 'Could not process this image'}
                </h3>
                <p className="mt-1 text-xs text-rose-300">
                  {activeItem.status === 'cancelled'
                    ? 'Retry whenever you are ready.'
                    : activeItem.error ?? 'An unexpected error occurred.'}
                </p>
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <MotionButton
                    studio
                    variant="primary"
                    size="sm"
                    onClick={() => retryItem(activeItem.id)}
                  >
                    <RefreshIcon className="h-3.5 w-3.5" />
                    <span>Retry</span>
                  </MotionButton>
                  <MotionButton
                    studio
                    variant="danger"
                    size="sm"
                    onClick={() => removeItem(activeItem.id)}
                  >
                    <TrashIcon className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </MotionButton>
                </div>
              </div>
            </div>
          )}

        {/* Stage info pill when viewing completed item */}
        {activeItem?.status === 'done' && (
          <div className="pointer-events-none absolute top-3 left-3 hidden sm:block">
            <div className="rounded-full border border-slate-800/90 bg-[#0a0b0d]/85 px-3 py-1 text-[11px] text-slate-300 backdrop-blur-sm">
              {activeStage === 'drop'
                ? 'Move pointer to tilt slab · Click Peel cube to lift cutout'
                : 'Cutout lifted · Click Drop cube to inspect original slab'}
            </div>
          </div>
        )}
      </section>

      {/* Bottom 6-Cube Stage Track */}
      <StageTrack
        activeStage={activeStage}
        completedStages={completedStages}
        activeItem={activeItem}
        onSelectStage={handleSelectStage}
        onUnavailableSelect={(label) =>
          setStepNotice(`${label} will be unlocked in Step 2. Single PNG and batch ZIP downloads already work above.`)
        }
      />

      {/* Multi-image Filmstrip & Existing BatchToolbar */}
      {items.length > 0 && (
        <div className="space-y-3">
          <div
            aria-label="Uploaded images in workspace"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {items.map((item) => {
              const isSelected = activeItem?.id === item.id;
              const thumbSrc = item.thumbnailUrl ?? item.originalUrl;
              return (
                <div
                  key={item.id}
                  className={`flex shrink-0 items-center gap-2 rounded-full border py-1 pr-1.5 pl-1.5 transition-colors ${
                    isSelected
                      ? 'border-teal-400 bg-teal-950/50 text-white'
                      : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    className="flex cursor-pointer items-center gap-2 rounded-full pr-1 text-left"
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-800">
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="h-3.5 w-3.5 text-slate-400" />
                      )}
                    </span>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${getFilmstripDotClass(item)}`}
                    />
                    <span className="max-w-[110px] truncate text-xs font-medium">
                      {item.name}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    aria-label={`Remove ${item.name}`}
                    className="cursor-pointer rounded-full p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                  >
                    <XIcon className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="dark">
            <BatchToolbar
              items={items}
              batchStats={batchStats}
              isPaused={isPaused}
              concurrency={concurrency}
              onPause={pauseQueue}
              onResume={resumeQueue}
              onCancel={cancelQueue}
              onClearAll={clearAll}
              resolveResultBlob={resolveResultBlob}
            />
          </div>
        </div>
      )}
    </motion.main>
  );
}
