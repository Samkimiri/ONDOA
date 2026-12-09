import { MotionConfig } from 'motion/react';
import { useEffect } from 'react';
import { BatchToolbar } from './components/BatchToolbar';
import { DropZone } from './components/DropZone';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { AlertCircleIcon, ImageIcon, XIcon } from './components/Icons';
import { VirtualizedImageGrid } from './components/VirtualizedImageGrid';
import { useImageQueue } from './hooks/useImageQueue';
import { useTheme } from './hooks/useTheme';
import { registerServiceWorker } from './services/registerServiceWorker';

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
      <div className="flex min-h-screen flex-col">
        <Header
          theme={theme}
          onToggleTheme={toggleTheme}
          qualityMode={qualityMode}
          onQualityModeChange={setQualityMode}
          activeMode={activeMode}
          offlineReady={offlineReady}
          warmupPercent={warmupPercent}
        />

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
              className="flex flex-col items-center justify-center rounded-2xl border border-slate-200/80 bg-white/60 px-6 py-12 text-center dark:border-slate-800/80 dark:bg-slate-900/40"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                <ImageIcon className="h-6 w-6" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
                No images yet
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-600 sm:text-sm dark:text-slate-400">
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
      </div>
    </MotionConfig>
  );
}

export default App;
