import JSZip from 'jszip';
import type { BackgroundOption, ImageItem } from '../types/image';
import { buildUniqueDownloadNames, buildZipFilename } from './downloadNaming';

function loadImageFromUrl(url: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Failed to load image for export.'));
    image.src = url;
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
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

  const fgUrl = URL.createObjectURL(resultBlob);
  try {
    const fgImage = await loadImageFromUrl(fgUrl);
    const width = fgImage.naturalWidth;
    const height = fgImage.naturalHeight;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser 2D canvas context is unavailable.');
    }

    if (background.type === 'color') {
      ctx.fillStyle = background.color;
      ctx.fillRect(0, 0, width, height);
    } else if (background.type === 'image') {
      const bgImage = await loadImageFromUrl(background.imageUrl);
      const scale = Math.max(width / bgImage.naturalWidth, height / bgImage.naturalHeight);
      const drawWidth = bgImage.naturalWidth * scale;
      const drawHeight = bgImage.naturalHeight * scale;
      const offsetX = (width - drawWidth) / 2;
      const offsetY = (height - drawHeight) / 2;
      ctx.drawImage(bgImage, offsetX, offsetY, drawWidth, drawHeight);
    }

    ctx.drawImage(fgImage, 0, 0, width, height);
    return await canvasToPngBlob(canvas);
  } finally {
    URL.revokeObjectURL(fgUrl);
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

export async function downloadAllAsZip(items: readonly ImageItem[]): Promise<void> {
  const readyItems = items.filter(
    (item): item is ImageItem & { resultBlob: Blob } =>
      item.status === 'done' && item.resultBlob !== null,
  );

  if (readyItems.length === 0) {
    return;
  }

  const zip = new JSZip();
  const outputNames = buildUniqueDownloadNames(readyItems.map((item) => item.name));

  for (let i = 0; i < readyItems.length; i += 1) {
    const item = readyItems[i];
    const filename = outputNames[i];
    const compositedBlob = await composeResultBlob(item.resultBlob, item.background);
    zip.file(filename, compositedBlob);
  }

  const zipBlob: Blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  triggerBlobDownload(zipBlob, buildZipFilename());
}
