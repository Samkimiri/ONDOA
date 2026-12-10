import { downloadZip } from 'client-zip';
import { startServiceWorkerStreamDownload } from '../services/registerServiceWorker';
import type { ImageItem } from '../types/image';
import { composeResultBlob, triggerBlobDownload } from './canvasCompose';
import { buildUniqueDownloadNames, buildZipFilename } from './downloadNaming';

export interface ZipStreamProgress {
  completed: number;
  total: number;
}

export async function streamDownloadAllAsZip(
  items: readonly ImageItem[],
  resolveResultBlob: (item: ImageItem) => Promise<Blob | null>,
  onProgress?: (progress: ZipStreamProgress) => void,
): Promise<void> {
  const readyItems = items.filter((item) => item.status === 'done');
  if (readyItems.length === 0) {
    return;
  }

  const outputNames = buildUniqueDownloadNames(readyItems.map((item) => item.name));
  const total = readyItems.length;
  let completed = 0;

  async function* generateZipEntries() {
    for (let i = 0; i < readyItems.length; i += 1) {
      const item = readyItems[i];
      const rawBlob = await resolveResultBlob(item);
      if (!rawBlob) {
        completed += 1;
        onProgress?.({ completed, total });
        continue;
      }

      const composited = await composeResultBlob(rawBlob, item.background);
      completed += 1;
      onProgress?.({ completed, total });

      yield {
        name: outputNames[i],
        lastModified: new Date(item.file.lastModified || Date.now()),
        input: composited,
      };
    }
  }

  const zipFilename = buildZipFilename();
  const zipResponse = downloadZip(generateZipEntries());

  if (zipResponse.body) {
    const streamed = await startServiceWorkerStreamDownload(
      zipFilename,
      zipResponse.body,
    );
    if (streamed) {
      return;
    }
  }

  const fallbackBlob = await zipResponse.blob();
  triggerBlobDownload(fallbackBlob, zipFilename);
}
