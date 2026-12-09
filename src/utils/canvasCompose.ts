import type { BackgroundOption } from '../types/image';

type DrawableSource = ImageBitmap | HTMLImageElement;

async function decodeDrawable(source: Blob | string): Promise<{
  drawable: DrawableSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === 'function') {
    try {
      const blob =
        typeof source === 'string' ? await (await fetch(source)).blob() : source;
      const bitmap = await createImageBitmap(blob);
      return {
        drawable: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement below
    }
  }

  const url = typeof source === 'string' ? source : URL.createObjectURL(source);
  const revokeAfter = typeof source !== 'string';
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to load image for export.'));
      image.src = url;
    });
    return {
      drawable: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => {
        if (revokeAfter) {
          URL.revokeObjectURL(url);
        }
      },
    };
  } catch (error) {
    if (revokeAfter) {
      URL.revokeObjectURL(url);
    }
    throw error;
  }
}

async function encodeCanvasToPng(
  canvas: OffscreenCanvas | HTMLCanvasElement,
): Promise<Blob> {
  if (typeof OffscreenCanvas !== 'undefined' && canvas instanceof OffscreenCanvas) {
    return canvas.convertToBlob({ type: 'image/png' });
  }
  const htmlCanvas = canvas as HTMLCanvasElement;
  return new Promise<Blob>((resolve, reject) => {
    htmlCanvas.toBlob((blob) => {
      if (blob) {
        resolve(blob);
      } else {
        reject(new Error('Failed to encode composited PNG image.'));
      }
    }, 'image/png');
  });
}

export async function composeResultBlob(
  resultBlob: Blob,
  background: BackgroundOption,
): Promise<Blob> {
  if (background.type === 'transparent') {
    return resultBlob;
  }

  const fg = await decodeDrawable(resultBlob);
  let bg: Awaited<ReturnType<typeof decodeDrawable>> | null = null;
  let canvas: OffscreenCanvas | HTMLCanvasElement | null = null;

  try {
    const width = fg.width;
    const height = fg.height;

    canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(width, height)
        : Object.assign(document.createElement('canvas'), { width, height });

    const ctx = canvas.getContext('2d') as
      | OffscreenCanvasRenderingContext2D
      | CanvasRenderingContext2D
      | null;
    if (!ctx) {
      throw new Error('Browser 2D canvas context is unavailable.');
    }

    if (background.type === 'color') {
      ctx.fillStyle = background.color;
      ctx.fillRect(0, 0, width, height);
    } else if (background.type === 'image') {
      bg = await decodeDrawable(background.imageUrl);
      const scale = Math.max(width / bg.width, height / bg.height);
      const drawWidth = bg.width * scale;
      const drawHeight = bg.height * scale;
      const offsetX = (width - drawWidth) / 2;
      const offsetY = (height - drawHeight) / 2;
      ctx.drawImage(bg.drawable, offsetX, offsetY, drawWidth, drawHeight);
    }

    ctx.drawImage(fg.drawable, 0, 0, width, height);
    return await encodeCanvasToPng(canvas);
  } finally {
    fg.cleanup();
    bg?.cleanup();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1000);
}
