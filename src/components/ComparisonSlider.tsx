import { useCallback, useRef, useState } from 'react';
import type { BackgroundOption } from '../types/image';
import { ChevronsLeftRightIcon } from './Icons';

interface ComparisonSliderProps {
  originalUrl: string;
  resultUrl: string;
  fileName: string;
  background: BackgroundOption;
  width: number | null;
  height: number | null;
}

export function ComparisonSlider({
  originalUrl,
  resultUrl,
  fileName,
  background,
  width,
  height,
}: ComparisonSliderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState(50);
  const [isDragging, setIsDragging] = useState(false);

  const clampPosition = (value: number) => Math.min(100, Math.max(0, value));

  const updateFromClientX = useCallback((clientX: number) => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) {
      return;
    }
    const nextPercent = ((clientX - rect.left) / rect.width) * 100;
    setPosition(clampPosition(nextPercent));
  }, []);

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') {
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
    updateFromClientX(event.clientX);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) {
      return;
    }
    updateFromClientX(event.clientX);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setIsDragging(false);
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 1 : 5;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setPosition((prev) => clampPosition(prev - step));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setPosition((prev) => clampPosition(prev + step));
    } else if (event.key === 'Home') {
      event.preventDefault();
      setPosition(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setPosition(100);
    }
  };

  const aspectStyle: React.CSSProperties =
    width && height ? { aspectRatio: `${width} / ${height}` } : { aspectRatio: '4 / 3' };

  const afterBackdropStyle: React.CSSProperties | undefined =
    background.type === 'color'
      ? { backgroundColor: background.color }
      : background.type === 'image'
        ? {
            backgroundImage: `url(${background.imageUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }
        : undefined;

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={aspectStyle}
      className={`relative max-h-[420px] w-full select-none overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 ${
        background.type === 'transparent' ? 'bg-checkerboard' : ''
      } touch-none cursor-ew-resize`}
    >
      {afterBackdropStyle && (
        <div
          aria-hidden="true"
          style={afterBackdropStyle}
          className="pointer-events-none absolute inset-0"
        />
      )}

      {/* After (background removed) layer */}
      <img
        src={resultUrl}
        alt={`${fileName} with background removed`}
        draggable={false}
        className="pointer-events-none relative h-full w-full object-contain"
      />

      {/* Before (original) layer clipped from the right */}
      <div
        aria-hidden="true"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        className="pointer-events-none absolute inset-0 bg-zinc-100 dark:bg-zinc-950"
      >
        <img
          src={originalUrl}
          alt=""
          draggable={false}
          className="h-full w-full object-contain"
        />
      </div>

      {/* Corner badges */}
      <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-md bg-zinc-950/80 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
        Before
      </span>
      <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-md bg-zinc-950/80 px-2 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
        After
      </span>

      {/* Divider line */}
      <div
        aria-hidden="true"
        style={{ left: `${position}%` }}
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgba(9,9,11,0.55)]"
      />

      {/* Accessible slider handle */}
      <div
        role="slider"
        tabIndex={0}
        aria-label={`Before and after comparison for ${fileName}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(position)}
        onKeyDown={handleKeyDown}
        onPointerDown={(event) => {
          event.stopPropagation();
          const parent = containerRef.current;
          if (parent) {
            parent.setPointerCapture(event.pointerId);
          }
          setIsDragging(true);
        }}
        style={{ left: `${position}%` }}
        className="absolute top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-teal-700 text-white shadow-md transition-colors hover:bg-teal-800 focus-visible:ring-2 focus-visible:ring-teal-400 focus-visible:ring-offset-2 dark:bg-teal-400 dark:text-zinc-950 dark:hover:bg-teal-300"
      >
        <ChevronsLeftRightIcon className="h-4 w-4" />
      </div>
    </div>
  );
}
