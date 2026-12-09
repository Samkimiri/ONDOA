import { MODEL_CACHE_NAME, MODEL_PUBLIC_PATH } from './modelCache';

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw.js', {
      scope: '/',
    });
    return registration;
  } catch {
    return null;
  }
}

export async function isOfflineModelCached(): Promise<boolean> {
  if (typeof caches === 'undefined') {
    return false;
  }
  try {
    const cache = await caches.open(MODEL_CACHE_NAME);
    const keys = await cache.keys();
    const hasResourcesJson = keys.some((req) =>
      req.url.startsWith(`${MODEL_PUBLIC_PATH}resources.json`),
    );
    const hasChunks = keys.some(
      (req) =>
        req.url.startsWith(MODEL_PUBLIC_PATH) && !req.url.endsWith('resources.json'),
    );
    return hasResourcesJson && hasChunks;
  } catch {
    return false;
  }
}

export async function startServiceWorkerStreamDownload(
  filename: string,
  stream: ReadableStream<Uint8Array>,
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return false;
  }

  const controller = navigator.serviceWorker.controller;
  if (!controller) {
    return false;
  }

  const id = crypto.randomUUID();
  const dataChannel = new MessageChannel();
  const ackChannel = new MessageChannel();

  const readyPromise = new Promise<boolean>((resolve) => {
    const timer = window.setTimeout(() => resolve(false), 1500);
    ackChannel.port1.onmessage = () => {
      window.clearTimeout(timer);
      resolve(true);
    };
  });

  controller.postMessage(
    {
      type: 'REGISTER_STREAM_DOWNLOAD',
      id,
      filename,
    },
    [dataChannel.port2, ackChannel.port2],
  );

  const isReady = await readyPromise;
  ackChannel.port1.close();
  if (!isReady) {
    dataChannel.port1.close();
    return false;
  }

  // Trigger native browser download backed by the service worker stream
  const iframe = document.createElement('iframe');
  iframe.style.display = 'none';
  iframe.src = `/__ondoa_download/${id}`;
  document.body.appendChild(iframe);

  const reader = stream.getReader();
  let cancelled = false;
  dataChannel.port1.onmessage = (event) => {
    if (event.data && event.data.type === 'cancel') {
      cancelled = true;
      void reader.cancel();
    }
  };

  try {
    while (!cancelled) {
      const { value, done } = await reader.read();
      if (done) {
        dataChannel.port1.postMessage({ type: 'end' });
        break;
      }
      if (value && value.byteLength > 0) {
        const copy = value.slice();
        dataChannel.port1.postMessage(
          { type: 'chunk', chunk: copy.buffer },
          [copy.buffer],
        );
      }
    }
    return true;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'ZIP streaming failed';
    dataChannel.port1.postMessage({ type: 'error', message });
    throw error;
  } finally {
    dataChannel.port1.close();
    window.setTimeout(() => {
      iframe.remove();
    }, 5000);
  }
}
