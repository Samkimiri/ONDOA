import { motion } from 'motion/react';
import { useRef, useState } from 'react';
import { ImageIcon, ShieldCheckIcon, UploadIcon } from './Icons';
import { MotionButton } from './MotionButton';

interface DropZoneProps {
  currentCount: number;
  onFilesSelected: (files: File[]) => void;
}

export function DropZone({ currentCount, onFilesSelected }: DropZoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);
  const [isDragging, setIsDragging] = useState(false);

  const openFilePicker = () => {
    inputRef.current?.click();
  };

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files;
    if (fileList && fileList.length > 0) {
      onFilesSelected(Array.from(fileList));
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

    const droppedFiles = Array.from(event.dataTransfer.files);
    if (droppedFiles.length > 0) {
      onFilesSelected(droppedFiles);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openFilePicker();
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      aria-label="Image upload"
    >
      <input
        ref={inputRef}
        type="file"
        multiple
        accept="image/jpeg,image/png,image/webp,image/avif,image/bmp,image/gif,.jpg,.jpeg,.png,.webp,.avif,.bmp,.gif"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Choose image files to remove background"
      />

      <motion.div
        role="button"
        tabIndex={0}
        aria-label="Drop images here, press Enter to choose files, or paste from clipboard"
        onClick={openFilePicker}
        onKeyDown={handleKeyDown}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        animate={{ scale: isDragging ? 1.015 : 1 }}
        transition={{ duration: 0.18, ease: 'easeOut' }}
        className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors sm:px-10 sm:py-12 ${
          isDragging
            ? 'cursor-copy border-teal-700 bg-teal-50/70 shadow-md dark:border-teal-400 dark:bg-teal-950/30'
            : 'border-zinc-300 bg-white hover:border-teal-700/60 hover:bg-zinc-50/80 dark:border-zinc-800 dark:bg-[#111114] dark:hover:border-teal-400/60 dark:hover:bg-zinc-900/90'
        }`}
      >
        <div
          className={`mb-4 flex h-14 w-14 items-center justify-center rounded-2xl transition-colors ${
            isDragging
              ? 'bg-teal-700 text-white dark:bg-teal-400 dark:text-zinc-950'
              : 'bg-teal-50 text-teal-700 group-hover:bg-teal-100/80 dark:bg-teal-950/60 dark:text-teal-400 dark:group-hover:bg-teal-900/60'
          }`}
        >
          {isDragging ? <ImageIcon className="h-7 w-7" /> : <UploadIcon className="h-7 w-7" />}
        </div>

        <h2 className="text-base font-semibold text-zinc-900 sm:text-lg dark:text-zinc-50">
          {isDragging ? 'Drop your images to start' : 'Drop images here, paste, or browse'}
        </h2>

        <p className="mt-1.5 max-w-lg text-xs text-zinc-600 sm:text-sm dark:text-zinc-400">
          Supports JPG, PNG, WebP, AVIF, BMP, and GIF — any file size or batch count.
          Paste anytime with Ctrl+V / Cmd+V.
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <MotionButton
            variant="primary"
            onClick={(event) => {
              event.stopPropagation();
              openFilePicker();
            }}
          >
            <UploadIcon className="h-4 w-4" />
            <span>Choose images</span>
          </MotionButton>

          <span className="rounded-full border border-zinc-200 bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            {currentCount > 0 ? `${currentCount} in workspace` : 'Unlimited batch · Free'}
          </span>
        </div>

        <p className="mt-5 inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0 text-teal-700 dark:text-teal-400" />
          <span>Images never leave your device — processed locally in your browser.</span>
        </p>
      </motion.div>
    </motion.section>
  );
}
