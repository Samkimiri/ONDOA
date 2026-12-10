import { MotionConfig } from 'motion/react';
import { Suspense, lazy, useEffect } from 'react';
import { BatchToolbar } from './components/BatchToolbar';
import { DropZone } from './components/DropZone';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { AlertCircleIcon, ImageIcon, XIcon } from './components/Icons';
import { VirtualizedImageGrid } from './components/VirtualizedImageGrid';
import { useImageQueue } from './hooks/useImageQueue';
import { useLiftPreferences } from './hooks/useLiftPreferences';
import { useTheme } from './hooks/useTheme';
import { registerServiceWorker } from './services/registerServiceWorker';

const LiftWorkspace = lazy(() =>
  import('./components/lift/LiftWorkspace').then((mod) => ({
    default: mod.LiftWorkspace,
  })),
);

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

export function App() {
  const { theme, toggleTheme } = useTheme();
  const {
    viewMode,
    setViewMode,
    lowPower,
    fallbackNotice,
    dismissFallbackNotice,
    triggerRuntimeFallback,
    skipAnimation,
    setSkipAnimation,
    reducedMotion,
  } = useLiftPreferences();
  const {
    items,
    validationErrors,
    isPaused,
    qualityMode,
    activeMode,
    offlineReady,
    warmupPercent,
    batchStats,
    concurrency,
    addFiles,
    pauseQueue,
    resumeQueue,
    cancelQueue,
    removeItem,
    retryItem,
    updateBackground,
    resolveResultBlob,
    setQualityMode,
    clearAll,
    dismissErrors,
  } = useImageQueue();

  useEffect(() => {
    void registerServiceWorker();
  }, []);

  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (isEditableElement(event.target)) {
        return;
      }

      const clipboard = event.clipboardData;
      if (!clipboard) {
        return;
      }

      const pastedFiles: File[] = [];
      for (const item of Array.from(clipboard.items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            pastedFiles.push(file);
          }
        }
      }

      if (pastedFiles.length === 0 && clipboard.files.length > 0) {
        pastedFiles.push(...Array.from(clipboard.files));
      }

      if (pastedFiles.length > 0) {
        event.preventDefault();
        addFiles(pastedFiles);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [addFiles]);

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={
          viewMode === 'lift'
            ? 'lift-studio flex min-h-screen flex-col'
            : 'flex min-h-screen flex-col'
        }
      >
        <Header
          theme={theme}
          onToggleTheme={toggleTheme}
          qualityMode={qualityMode}
          onQualityModeChange={setQualityMode}
          activeMode={activeMode}
          offlineReady={offlineReady}
          warmupPercent={warmupPercent}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
        />

        {fallbackNotice && (
          <div className="mx-auto w-full max-w-5xl px-4 pt-4 sm:px-6">
            <div
              role="status"
              aria-live="polite"
              className="flex items-center justify-between gap-3 rounded-xl border border-teal-700/25 bg-teal-50/80 px-4 py-2.5 text-xs text-teal-950 sm:text-sm dark:border-teal-800/60 dark:bg-teal-950/40 dark:text-teal-200"
            >
              <span>{fallbackNotice}</span>
              <button
                type="button"
                onClick={dismissFallbackNotice}
                aria-label="Dismiss view notice"
                className="cursor-pointer rounded-lg p-1 text-teal-700 hover:bg-teal-100 dark:text-teal-300 dark:hover:bg-teal-900/60"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {viewMode === 'lift' ? (
          <>
            <Suspense
              fallback={
                <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-3 px-4 py-12 text-center">
                  <div className="h-9 w-9 animate-spin rounded-full border-2 border-zinc-800 border-t-teal-400" />
                  <p className="text-sm text-zinc-400">Loading The Lift 3D studio...</p>
                </main>
              }
            >
              <LiftWorkspace
                items={items}
                validationErrors={validationErrors}
                isPaused={isPaused}
                batchStats={batchStats}
                concurrency={concurrency}
                addFiles={addFiles}
                pauseQueue={pauseQueue}
                resumeQueue={resumeQueue}
                cancelQueue={cancelQueue}
                removeItem={removeItem}
                retryItem={retryItem}
                updateBackground={updateBackground}
                resolveResultBlob={resolveResultBlob}
                clearAll={clearAll}
                dismissErrors={dismissErrors}
                skipAnimation={skipAnimation}
                onToggleSkipAnimation={() => setSkipAnimation(!skipAnimation)}
                reducedMotion={reducedMotion}
                lowPower={lowPower}
                onFallbackToClassic={triggerRuntimeFallback}
                onSwitchToClassic={() => setViewMode('classic')}
              />
            </Suspense>
            <div className="dark mt-auto">
              <Footer />
            </div>
          </>
        ) : (
          <>
            <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
              <DropZone currentCount={items.length} onFilesSelected={addFiles} />

              {validationErrors.length > 0 && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="flex items-start justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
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
                    className="cursor-pointer rounded-lg p-1 text-rose-700 hover:bg-rose-100 dark:text-rose-300 dark:hover:bg-rose-900/50"
                  >
                    <XIcon className="h-4 w-4" />
                  </button>
                </div>
              )}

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

              {items.length === 0 ? (
                <section
                  aria-label="Empty workspace"
                  className="flex flex-col items-center justify-center rounded-2xl border border-zinc-200/80 bg-white/70 px-6 py-12 text-center dark:border-zinc-800/80 dark:bg-[#111114]/70"
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
                    <ImageIcon className="h-6 w-6" />
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                    No images yet
                  </h3>
                  <p className="mt-1 max-w-md text-xs text-zinc-600 sm:text-sm dark:text-zinc-400">
                    Add any number of photos above to strip their backgrounds cleanly, compare
                    before and after, swap in a custom backdrop, and export full-resolution PNGs.
                  </p>
                </section>
              ) : (
                <VirtualizedImageGrid
                  items={items}
                  onRemove={removeItem}
                  onRetry={retryItem}
                  onBackgroundChange={updateBackground}
                  resolveResultBlob={resolveResultBlob}
                />
              )}
            </main>

            <Footer />
          </>
        )}
      </div>
    </MotionConfig>
  );
}

export default App;
