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
 * When targetAspect is provided, center-crops ("cover") to match composeResultBlob framing.
 */
export async function createDownscaledPreviewTexture(
  source: Blob | File | string,
  maxDim: number,
  targetAspect?: number,
): Promise<DisposablePreviewTexture> {
  const decoded = await loadImageSource(source);
  const canvas = document.createElement('canvas');

  try {
    const safeMax = Math.max(64, maxDim);
    let width: number;
    let height: number;
    let drawX = 0;
    let drawY = 0;
    let drawW: number;
    let drawH: number;

    if (typeof targetAspect === 'number' && Number.isFinite(targetAspect) && targetAspect > 0) {
      width = targetAspect >= 1 ? safeMax : Math.max(1, Math.round(safeMax * targetAspect));
      height = targetAspect >= 1 ? Math.max(1, Math.round(safeMax / targetAspect)) : safeMax;
      const coverScale = Math.max(width / decoded.width, height / decoded.height);
      drawW = decoded.width * coverScale;
      drawH = decoded.height * coverScale;
      drawX = (width - drawW) / 2;
      drawY = (height - drawH) / 2;
    } else {
      const scale = Math.min(1, safeMax / Math.max(1, decoded.width, decoded.height));
      width = Math.max(1, Math.round(decoded.width * scale));
      height = Math.max(1, Math.round(decoded.height * scale));
      drawW = width;
      drawH = height;
    }

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('2D canvas context unavailable for preview texture.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.drawable, drawX, drawY, drawW, drawH);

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

/**
 * Creates a neutral graphite checkerboard texture for the transparent Stage panel.
 */
export function createCheckerboardPreviewTexture(
  size: number = 256,
  cells: number = 12,
): DisposablePreviewTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cellSize = size / cells;
    for (let row = 0; row < cells; row += 1) {
      for (let col = 0; col < cells; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#18181b' : '#27272a';
        ctx.fillRect(col * cellSize, row * cellSize, cellSize + 0.5, cellSize + 0.5);
      }
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;

  let disposed = false;
  return {
    texture,
    width: size,
    height: size,
    aspect: 1,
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
}
