const APP_SHELL_CACHE = 'ondoa-app-shell-v1';
const MODEL_CACHE = 'ondoa-model-cache-v1';
const MODEL_ORIGIN_PREFIX = 'https://staticimgly.com/@imgly/background-removal-data/';
const STREAM_PREFIX = '/__ondoa_download/';

const pendingStreams = new Map();

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(APP_SHELL_CACHE).then((cache) => {
      return cache.addAll(['/', '/index.html', '/favicon.svg']).catch(() => undefined);
    }),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== APP_SHELL_CACHE && key !== MODEL_CACHE)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') {
    return;
  }

  if (data.type === 'REGISTER_STREAM_DOWNLOAD' && data.id && event.ports && event.ports[0]) {
    const port = event.ports[0];
    const filename = typeof data.filename === 'string' ? data.filename : 'ondoa-results.zip';

    const stream = new ReadableStream({
      start(controller) {
        port.onmessage = (msgEvent) => {
          const payload = msgEvent.data;
          if (!payload) {
            return;
          }
          if (payload.type === 'chunk' && payload.chunk) {
            controller.enqueue(new Uint8Array(payload.chunk));
          } else if (payload.type === 'end') {
            controller.close();
            port.close();
          } else if (payload.type === 'error') {
            controller.error(new Error(payload.message || 'ZIP stream aborted'));
            port.close();
          }
        };
      },
      cancel() {
        try {
          port.postMessage({ type: 'cancel' });
          port.close();
        } catch {
          // Ignore closed port
        }
      },
    });

    pendingStreams.set(data.id, { stream, filename });
    if (event.ports[1]) {
      event.ports[1].postMessage({ ready: true });
    }
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Virtual streaming ZIP download endpoint
  if (url.origin === self.location.origin && url.pathname.startsWith(STREAM_PREFIX)) {
    const id = url.pathname.slice(STREAM_PREFIX.length);
    const entry = pendingStreams.get(id);
    if (!entry) {
      return;
    }
    pendingStreams.delete(id);

    const safeFilename = entry.filename.replace(/["\r\n]/g, '');
    const headers = new Headers({
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${safeFilename}"`,
      'Cache-Control': 'no-store',
    });

    event.respondWith(new Response(entry.stream, { status: 200, headers }));
    return;
  }

  if (request.method !== 'GET') {
    return;
  }

  // Cache-first for @imgly model and ONNX WASM chunks so offline works reliably
  if (request.url.startsWith(MODEL_ORIGIN_PREFIX)) {
    event.respondWith(
      caches.open(MODEL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          return cached;
        }
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
        }
        return response;
      }),
    );
    return;
  }

  // Same-origin app shell & bundled assets
  if (url.origin === self.location.origin) {
    if (request.mode === 'navigate') {
      event.respondWith(
        fetch(request)
          .then(async (response) => {
            if (response.ok) {
              const cache = await caches.open(APP_SHELL_CACHE);
              await cache.put('/index.html', response.clone());
            }
            return response;
          })
          .catch(async () => {
            const cache = await caches.open(APP_SHELL_CACHE);
            return (await cache.match('/index.html')) || Response.error();
          }),
      );
      return;
    }

    event.respondWith(
      caches.open(APP_SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) {
          // Stale-while-revalidate in background when online
          fetch(request)
            .then((networkRes) => {
              if (networkRes.ok) {
                void cache.put(request, networkRes);
              }
            })
            .catch(() => undefined);
          return cached;
        }
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
        }
        return response;
      }),
    );
  }
});
