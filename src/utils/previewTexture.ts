import * as THREE from 'three';

export interface DisposablePreviewTexture {
  texture: THREE.CanvasTexture;
  width: number;
  height: number;
  aspect: number;
  dispose: () => void;
}

async function loadImageSource(source: Blob | string): Promise<{
  drawable: ImageBitmap | HTMLImageElement;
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
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode preview texture.'));
      el.src = url;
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

/**
 * Creates a downscaled Three.js CanvasTexture for lightweight 3D previewing.
 * Keeps full-resolution blobs untouched for final export.
 */
export async function createDownscaledPreviewTexture(
  source: Blob | File | string,
  maxDim: number,
): Promise<DisposablePreviewTexture> {
  const decoded = await loadImageSource(source);
  const canvas = document.createElement('canvas');

  try {
    const safeMax = Math.max(64, maxDim);
    const scale = Math.min(1, safeMax / Math.max(1, decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable for preview texture.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.drawable, 0, 0, width, height);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.needsUpdate = true;

    let disposed = false;
    return {
      texture,
      width,
      height,
      aspect: width / height,
      dispose: () => {
        if (disposed) {
          return;
        }
        disposed = true;
        texture.dispose();
        canvas.width = 0;
        canvas.height = 0;
      },
    };
  } catch (error) {
    canvas.width = 0;
    canvas.height = 0;
    throw error;
  } finally {
    decoded.cleanup();
  }
}
