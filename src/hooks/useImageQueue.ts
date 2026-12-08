import { useCallback, useEffect, useRef, useState } from 'react';
import { removeImageBackground } from '../services/backgroundRemoval';
import type { BackgroundOption, ImageItem } from '../types/image';
import { validateBatchFiles } from '../utils/validation';

function revokeItemUrls(item: ImageItem): void {
  URL.revokeObjectURL(item.originalUrl);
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

  const itemsRef = useRef<ImageItem[]>([]);
  const processingIdRef = useRef<string | null>(null);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    return () => {
      for (const item of itemsRef.current) {
        revokeItemUrls(item);
      }
    };
  }, []);

  useEffect(() => {
    if (processingIdRef.current !== null) {
      return;
    }

    const nextItem = items.find((item) => item.status === 'queued');
    if (!nextItem) {
      return;
    }

    const targetId = nextItem.id;
    processingIdRef.current = targetId;

    const run = async () => {
      await Promise.resolve();

      setItems((prev) =>
        prev.map((item) =>
          item.id === targetId
            ? {
                ...item,
                status: 'processing',
                error: null,
                progress: {
                  stage: 'processing',
                  label: 'Preparing image...',
                  percent: null,
                },
              }
            : item,
        ),
      );

      try {
        const result = await removeImageBackground(nextItem.file, (progress) => {
          setItems((prev) =>
            prev.map((item) =>
              item.id === targetId && item.status === 'processing'
                ? { ...item, progress }
                : item,
            ),
          );
        });

        const stillPresent = itemsRef.current.some((item) => item.id === targetId);
        if (!stillPresent) {
          return;
        }

        const resultUrl = URL.createObjectURL(result.blob);
        setItems((prev) => {
          const exists = prev.some((item) => item.id === targetId);
          if (!exists) {
            URL.revokeObjectURL(resultUrl);
            return prev;
          }
          return prev.map((item) => {
            if (item.id !== targetId) {
              return item;
            }
            if (item.resultUrl) {
              URL.revokeObjectURL(item.resultUrl);
            }
            return {
              ...item,
              resultBlob: result.blob,
              resultUrl,
              width: result.width,
              height: result.height,
              status: 'done',
              progress: null,
              error: null,
            };
          });
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Background removal failed. Please retry.';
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
        if (processingIdRef.current === targetId) {
          processingIdRef.current = null;
        }
      }
    };

    void run();
  }, [items]);

  const addFiles = useCallback((files: readonly File[]) => {
    if (files.length === 0) {
      return;
    }

    const { accepted, errors } = validateBatchFiles(files, itemsRef.current.length);
    setValidationErrors(errors);

    if (accepted.length === 0) {
      return;
    }

    const newItems: ImageItem[] = accepted.map((file) => ({
      id: crypto.randomUUID(),
      file,
      name: file.name || 'clipboard-image.png',
      size: file.size,
      originalUrl: URL.createObjectURL(file),
      resultBlob: null,
      resultUrl: null,
      width: null,
      height: null,
      status: 'queued',
      progress: null,
      error: null,
      background: { type: 'transparent' },
    }));

    setItems((prev) => [...prev, ...newItems]);
  }, []);

  const removeItem = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        revokeItemUrls(target);
      }
      return prev.filter((item) => item.id !== id);
    });
  }, []);

  const retryItem = useCallback((id: string) => {
    setItems((prev) =>
      prev.map((item) => {
        if (item.id !== id) {
          return item;
        }
        if (item.resultUrl) {
          URL.revokeObjectURL(item.resultUrl);
        }
        return {
          ...item,
          resultBlob: null,
          resultUrl: null,
          status: 'queued',
          progress: null,
          error: null,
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

  const clearAll = useCallback(() => {
    for (const item of itemsRef.current) {
      revokeItemUrls(item);
    }
    processingIdRef.current = null;
    setItems([]);
    setValidationErrors([]);
  }, []);

  const dismissErrors = useCallback(() => {
    setValidationErrors([]);
  }, []);

  return {
    items,
    validationErrors,
    addFiles,
    removeItem,
    retryItem,
    updateBackground,
    clearAll,
    dismissErrors,
  };
}
