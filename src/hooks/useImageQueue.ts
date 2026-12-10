import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getBackgroundRemovalPool,
  removeImageBackground,
  warmupBackgroundRemovalModel,
} from '../services/backgroundRemoval';
import { isOfflineModelCached } from '../services/registerServiceWorker';
import type {
  BackgroundOption,
  BatchStats,
  ExecutionMode,
  ImageItem,
  QualityMode,
} from '../types/image';
import {
  clearResultStore,
  deleteResultBlob,
  getResultBlob,
  putResultBlob,
  shouldSpillToIndexedDb,
} from '../utils/resultStore';
import { validateBatchFiles } from '../utils/validation';
import {
  computeBatchStats,
  pickNextQueuedIds,
  updateAverageDuration,
} from './queueController';

const QUALITY_STORAGE_KEY = 'ondoa-quality-mode';

function readInitialQualityMode(): QualityMode {
  if (typeof window === 'undefined') {
    return 'fast';
  }
  try {
    const saved = localStorage.getItem(QUALITY_STORAGE_KEY);
    if (saved === 'best' || saved === 'fast') {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'fast';
}

function revokeItemUrls(item: ImageItem): void {
  if (item.originalUrl) {
    URL.revokeObjectURL(item.originalUrl);
  }
  if (item.thumbnailUrl) {
    URL.revokeObjectURL(item.thumbnailUrl);
  }
  if (item.resultUrl) {
    URL.revokeObjectURL(item.resultUrl);
  }
  if (item.background.type === 'image') {
    URL.revokeObjectURL(item.background.imageUrl);
  }
}

export function useImageQueue() {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isPaused, setIsPaused] = useState(false);
  const [qualityMode, setQualityModeState] = useState<QualityMode>(readInitialQualityMode);
  const [activeMode, setActiveMode] = useState<ExecutionMode | null>(null);
  const [offlineReady, setOfflineReady] = useState(false);
  const [warmupPercent, setWarmupPercent] = useState<number | null>(null);
  const [avgMsPerImage, setAvgMsPerImage] = useState<number | null>(null);
  const [concurrency, setConcurrency] = useState<number>(2);
  const [batchStartedAt, setBatchStartedAt] = useState<number | null>(null);

  const itemsRef = useRef<ImageItem[]>([]);
  const activeIdsRef = useRef<Set<string>>(new Set());
  const pausedRef = useRef(isPaused);
  const qualityRef = useRef<QualityMode>(qualityMode);
  const cancelledAllRef = useRef(false);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    pausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    qualityRef.current = qualityMode;
  }, [qualityMode]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        revokeItemUrls(item);
      }
      void clearResultStore();
    };
  }, []);

  // Warm up model and detect active backend immediately when the page opens
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const pool = await getBackgroundRemovalPool();
        if (!active) {
          return;
        }
        setConcurrency(pool.getCurrentConcurrency());
        const cached = await isOfflineModelCached();
        if (active && cached) {
          setOfflineReady(true);
        }

        const mode = await warmupBackgroundRemovalModel(
          qualityRef.current,
          (loaded, total) => {
            if (active && total > 0) {
              setWarmupPercent(
                Math.min(100, Math.max(0, Math.round((loaded / total) * 100))),
              );
            }
          },
        );
        if (!active) {
          return;
        }
        setActiveMode(mode);
        setOfflineReady(true);
        setWarmupPercent(null);
      } catch {
        if (active) {
          setWarmupPercent(null);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [qualityMode]);

  const setQualityMode = useCallback((next: QualityMode) => {
    setQualityModeState(next);
    try {
      localStorage.setItem(QUALITY_STORAGE_KEY, next);
    } catch {
      // Ignore storage write error
    }
  }, []);

  const dispatchSingleJob = useCallback((targetItem: ImageItem) => {
    const targetId = targetItem.id;
    activeIdsRef.current.add(targetId);

    const run = async () => {
      await Promise.resolve();

      setItems((prev) =>
        prev.map((item) =>
          item.id === targetId && item.status === 'queued'
            ? {
                ...item,
                status: 'processing',
                error: null,
                progress: {
                  stage: 'processing',
                  label: 'Starting worker...',
                  percent: null,
                },
              }
            : item,
        ),
      );

      try {
        const pool = await getBackgroundRemovalPool();
        setConcurrency(pool.getCurrentConcurrency());

        const pendingCount = itemsRef.current.filter(
          (item) => item.status === 'queued' || item.status === 'processing',
        ).length;
        const preferSolo = pendingCount <= 1 && activeIdsRef.current.size <= 1;

        const result = await removeImageBackground(
          targetItem.file,
          qualityRef.current,
          (progress) => {
            setItems((prev) =>
              prev.map((item) =>
                item.id === targetId && item.status === 'processing'
                  ? { ...item, progress }
                  : item,
              ),
            );
          },
          (mode) => {
            setActiveMode(mode);
          },
          preferSolo,
        );

        setOfflineReady(true);
        setConcurrency(pool.getCurrentConcurrency());

        const currentItems = itemsRef.current;
        const stillPresent = currentItems.some((item) => item.id === targetId);
        if (!stillPresent || cancelledAllRef.current) {
          return;
        }

        const totalItems = currentItems.length;
        const estimatedMemoryBytes = currentItems.reduce(
          (acc, entry) => acc + (entry.resultBlob?.size ?? 0),
          result.resultBlob.size,
        );
        const spillToDb = shouldSpillToIndexedDb(totalItems, estimatedMemoryBytes);

        let storageKey: string | null = null;
        let inMemoryBlob: Blob | null = result.resultBlob;
        let resultUrl: string | null = null;

        if (spillToDb) {
          try {
            storageKey = `result:${targetId}`;
            await putResultBlob(storageKey, result.resultBlob);
            inMemoryBlob = null;
          } catch {
            // Keep in memory if IndexedDB write fails
            storageKey = null;
            inMemoryBlob = result.resultBlob;
          }
        }

        if (!spillToDb || totalItems <= 12) {
          resultUrl = URL.createObjectURL(result.resultBlob);
        }

        const thumbnailUrl = URL.createObjectURL(result.thumbnailBlob);

        setAvgMsPerImage((prevAvg) =>
          updateAverageDuration(prevAvg, result.durationMs),
        );

        setItems((prev) => {
          const exists = prev.some((item) => item.id === targetId);
          if (!exists) {
            if (resultUrl) {
              URL.revokeObjectURL(resultUrl);
            }
            URL.revokeObjectURL(thumbnailUrl);
            if (storageKey) {
              void deleteResultBlob(storageKey);
            }
            return prev;
          }

          return prev.map((item) => {
            if (item.id !== targetId) {
              return item;
            }
            // Release original object URL for large batches once processed to save RAM
            const nextOriginalUrl =
              prev.length > 12 && item.originalUrl
                ? (URL.revokeObjectURL(item.originalUrl), null)
                : item.originalUrl;

            if (item.resultUrl) {
              URL.revokeObjectURL(item.resultUrl);
            }
            if (item.thumbnailUrl) {
              URL.revokeObjectURL(item.thumbnailUrl);
            }

            return {
              ...item,
              originalUrl: nextOriginalUrl,
              thumbnailUrl,
              resultBlob: inMemoryBlob,
              resultUrl,
              resultStorageKey: storageKey,
              width: result.width,
              height: result.height,
              status: 'done',
              progress: null,
              error: null,
              executionMode: result.executionMode,
              fallbackLabel: result.fallbackLabel,
              processingMs: result.durationMs,
            };
          });
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Image could not be processed. Please retry.';
        setItems((prev) =>
          prev.map((item) =>
            item.id === targetId
              ? {
                  ...item,
                  status: 'error',
                  progress: null,
                  error: message,
                }
              : item,
          ),
        );
      } finally {
        activeIdsRef.current.delete(targetId);
      }
    };

    void run();
  }, []);

  // Parallel queue scheduler
  useEffect(() => {
    if (isPaused) {
      return;
    }

    const nextIds = pickNextQueuedIds(
      items,
      activeIdsRef.current.size,
      concurrency,
      isPaused,
    );
    if (nextIds.length === 0) {
      return;
    }

    for (const id of nextIds) {
      const target = items.find((item) => item.id === id);
      if (target && !activeIdsRef.current.has(id)) {
        dispatchSingleJob(target);
      }
    }
  }, [items, isPaused, concurrency, dispatchSingleJob]);

  const addFiles = useCallback((files: readonly File[]) => {
    if (files.length === 0) {
      return;
    }

    cancelledAllRef.current = false;
    const { accepted, errors } = validateBatchFiles(files, itemsRef.current.length);
    setValidationErrors(errors);

    if (accepted.length === 0) {
      return;
    }

    const largeBatchIncoming = itemsRef.current.length + accepted.length > 12;

    const newItems: ImageItem[] = accepted.map((file) => ({
      id: crypto.randomUUID(),
      file,
      name: file.name || 'clipboard-image.png',
      size: file.size,
      // Skip eager original object URL creation on huge batches to keep DOM & RAM light
      originalUrl: largeBatchIncoming ? null : URL.createObjectURL(file),
      thumbnailUrl: null,
      resultBlob: null,
      resultUrl: null,
      resultStorageKey: null,
      width: null,
      height: null,
      status: 'queued',
      progress: null,
      error: null,
      background: { type: 'transparent' },
      executionMode: null,
      fallbackLabel: null,
      processingMs: null,
    }));

    setBatchStartedAt((prev) => prev ?? Date.now());
    setItems((prev) => [...prev, ...newItems]);
  }, []);

  const pauseQueue = useCallback(() => {
    setIsPaused(true);
  }, []);

  const resumeQueue = useCallback(() => {
    cancelledAllRef.current = false;
    setIsPaused(false);
  }, []);

  const cancelQueue = useCallback(() => {
    cancelledAllRef.current = true;
    setIsPaused(false);
    setItems((prev) =>
      prev.map((item) =>
        item.status === 'queued'
          ? {
              ...item,
              status: 'cancelled',
              progress: null,
            }
          : item,
      ),
    );
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        revokeItemUrls(target);
        if (target.resultStorageKey) {
          void deleteResultBlob(target.resultStorageKey);
        }
      }
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  const retryItem = useCallback((id: string) => {
    cancelledAllRef.current = false;
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) {
          return item;
        }
        if (item.resultUrl) {
          URL.revokeObjectURL(item.resultUrl);
        }
        if (item.thumbnailUrl) {
          URL.revokeObjectURL(item.thumbnailUrl);
        }
        if (item.resultStorageKey) {
          void deleteResultBlob(item.resultStorageKey);
        }
        return {
          ...item,
          thumbnailUrl: null,
          resultBlob: null,
          resultUrl: null,
          resultStorageKey: null,
          status: 'queued',
          progress: null,
          error: null,
          fallbackLabel: null,
        };
      }),
    );
  }, []);

  const updateBackground = useCallback((id: string, nextBackground: BackgroundOption) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) {
          return item;
        }
        if (
          item.background.type === 'image' &&
          (nextBackground.type !== 'image' ||
            nextBackground.imageUrl !== item.background.imageUrl)
        ) {
          URL.revokeObjectURL(item.background.imageUrl);
        }
        return {
          ...item,
          background: nextBackground,
        };
      }),
    );
  }, []);

  const resolveResultBlob = useCallback(async (item: ImageItem): Promise<Blob | null> => {
    if (item.resultBlob) {
      return item.resultBlob;
    }
    if (item.resultStorageKey) {
      return await getResultBlob(item.resultStorageKey);
    }
    return null;
  }, []);

  const clearAll = useCallback(() => {
    cancelledAllRef.current = true;
    for (const item of itemsRef.current) {
      revokeItemUrls(item);
    }
    activeIdsRef.current.clear();
    void clearResultStore();
    setItems([]);
    setValidationErrors([]);
    setIsPaused(false);
    setBatchStartedAt(null);
  }, []);

  const dismissErrors = useCallback(() => {
    setValidationErrors([]);
  }, []);

  const batchStats: BatchStats = useMemo(
    () => computeBatchStats(items, avgMsPerImage, concurrency, batchStartedAt),
    [items, avgMsPerImage, concurrency, batchStartedAt],
  );

  return {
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
  };
}
