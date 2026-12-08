import { removeBackground, type Config } from '@imgly/background-removal';
import type { ProcessingProgress } from '../types/image';

export interface RemovalResult {
  blob: Blob;
  width: number;
  height: number;
}

function mapProgress(key: string, current: number, total: number): ProcessingProgress {
  const percent =
    total > 0 ? Math.min(100, Math.max(0, Math.round((current / total) * 100))) : null;

  if (key.startsWith('fetch:')) {
    return {
      stage: 'downloading',
      label: 'Downloading AI model (first time only)...',
      percent,
    };
  }

  return {
    stage: 'processing',
    label: 'Removing background...',
    percent,
  };
}

export async function getImageDimensions(
  blob: Blob,
): Promise<{ width: number; height: number }> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not decode processed image dimensions.'));
      image.src = objectUrl;
    });
    return { width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function removeImageBackground(
  file: File,
  onProgress: (progress: ProcessingProgress) => void,
): Promise<RemovalResult> {
  const config: Config = {
    proxyToWorker: true,
    output: {
      format: 'image/png',
      quality: 1,
    },
    progress: (key: string, current: number, total: number) => {
      onProgress(mapProgress(key, current, total));
    },
  };

  try {
    const resultBlob = await removeBackground(file, config);
    const { width, height } = await getImageDimensions(resultBlob);
    return {
      blob: resultBlob,
      width,
      height,
    };
  } catch (error) {
    const detail =
      error instanceof Error && error.message.trim() !== ''
        ? error.message
        : 'Unexpected processing error.';
    throw new Error(`Background removal failed: ${detail}`);
  }
}
