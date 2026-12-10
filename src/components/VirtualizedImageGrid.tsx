import { AnimatePresence } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import type { BackgroundOption, ImageItem } from '../types/image';
import { ImageCard } from './ImageCard';

interface VirtualizedImageGridProps {
  items: readonly ImageItem[];
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
  onBackgroundChange: (id: string, background: BackgroundOption) => void;
  resolveResultBlob: (item: ImageItem) => Promise<Blob | null>;
}

const ESTIMATED_ROW_HEIGHT = 430;
const OVERSCAN_ROWS = 2;

export function VirtualizedImageGrid({
  items,
  onRemove,
  onRetry,
  onBackgroundChange,
  resolveResultBlob,
}: VirtualizedImageGridProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const [columns, setColumns] = useState(2);
  const [viewportRange, setViewportRange] = useState({ startRow: 0, endRow: 8 });

  const useVirtual = items.length > 12;

  useEffect(() => {
    if (!useVirtual) {
      return;
    }

    const updateLayout = () => {
      const width = window.innerWidth;
      const nextColumns = width >= 1024 ? 2 : 1;
      setColumns(nextColumns);

      const el = containerRef.current;
      const top = el ? el.getBoundingClientRect().top + window.scrollY : 0;
      const scrollTop = Math.max(0, window.scrollY - top);
      const viewportHeight = window.innerHeight || 800;

      const visibleStart = Math.floor(scrollTop / ESTIMATED_ROW_HEIGHT);
      const visibleEnd = Math.ceil((scrollTop + viewportHeight) / ESTIMATED_ROW_HEIGHT);

      setViewportRange({
        startRow: Math.max(0, visibleStart - OVERSCAN_ROWS),
        endRow: visibleEnd + OVERSCAN_ROWS,
      });
    };

    updateLayout();
    window.addEventListener('scroll', updateLayout, { passive: true });
    window.addEventListener('resize', updateLayout, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateLayout);
      window.removeEventListener('resize', updateLayout);
    };
  }, [useVirtual, items.length]);

  if (!useVirtual) {
    return (
      <section aria-label="Processed images" className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <AnimatePresence mode="popLayout">
          {items.map((item) => (
            <ImageCard
              key={item.id}
              item={item}
              onRemove={onRemove}
              onRetry={onRetry}
              onBackgroundChange={onBackgroundChange}
              resolveResultBlob={resolveResultBlob}
            />
          ))}
        </AnimatePresence>
      </section>
    );
  }

  const totalRows = Math.ceil(items.length / columns);
  const clampedStartRow = Math.min(totalRows, Math.max(0, viewportRange.startRow));
  const clampedEndRow = Math.min(totalRows, Math.max(clampedStartRow + 1, viewportRange.endRow));

  const startIndex = clampedStartRow * columns;
  const endIndex = Math.min(items.length, clampedEndRow * columns);
  const visibleItems = items.slice(startIndex, endIndex);

  const topSpacerHeight = clampedStartRow * ESTIMATED_ROW_HEIGHT;
  const bottomSpacerHeight = Math.max(0, (totalRows - clampedEndRow) * ESTIMATED_ROW_HEIGHT);

  return (
    <section
      ref={containerRef}
      aria-label="Processed images"
      data-testid="virtualized-grid"
      className="flex flex-col"
    >
      {topSpacerHeight > 0 && <div style={{ height: topSpacerHeight }} aria-hidden="true" />}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {visibleItems.map((item) => (
          <ImageCard
            key={item.id}
            item={item}
            compact
            onRemove={onRemove}
            onRetry={onRetry}
            onBackgroundChange={onBackgroundChange}
            resolveResultBlob={resolveResultBlob}
          />
        ))}
      </div>

      {bottomSpacerHeight > 0 && (
        <div style={{ height: bottomSpacerHeight }} aria-hidden="true" />
      )}
    </section>
  );
}
