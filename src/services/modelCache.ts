export const MODEL_CACHE_NAME = 'ondoa-model-cache-v1';
export const MODEL_PUBLIC_PATH =
  'https://staticimgly.com/@imgly/background-removal-data/1.7.0/dist/';

const BACKOFF_DELAYS_MS = [500, 1500, 3500, 7000] as const;

interface ResourceChunk {
  name: string;
  offsets: [number, number];
}

interface ResourceEntry {
  size: number;
  mime: string;
  chunks: ResourceChunk[];
}

type ResourceManifest = Record<string, ResourceEntry>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithRetry(
  input: RequestInfo | URL,
  init?: RequestInit,
  maxRetries: number = BACKOFF_DELAYS_MS.length,
): Promise<Response> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      const response = await fetch(input, init);
      if (response.ok || (response.status >= 400 && response.status < 500 && response.status !== 429)) {
        return response;
      }
      lastError = new Error(`HTTP ${response.status} while fetching model asset`);
    } catch (error) {
      lastError = error;
    }

    if (attempt < maxRetries) {
      const baseDelay =
        BACKOFF_DELAYS_MS[Math.min(attempt, BACKOFF_DELAYS_MS.length - 1)];
      const jitter = Math.round(Math.random() * 250);
      await sleep(baseDelay + jitter);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Network request for AI model asset failed after retries.');
}

async function openModelCache(): Promise<Cache | null> {
  if (typeof caches === 'undefined') {
    return null;
  }
  try {
    return await caches.open(MODEL_CACHE_NAME);
  } catch {
    return null;
  }
}

export async function cachedModelFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const url =
    typeof input === 'string'
      ? input
      : input instanceof URL
        ? input.toString()
        : input.url;

  const cache = await openModelCache();
  if (cache) {
    const cached = await cache.match(url);
    if (cached) {
      return cached;
    }
  }

  const response = await fetchWithRetry(url, init);
  if (response.ok && cache) {
    try {
      await cache.put(url, response.clone());
    } catch {
      // Ignore quota exceeded when caching optional clone
    }
  }
  return response;
}

const inflightPreloads = new Map<string, Promise<void>>();
const completedPreloads = new Set<string>();

export function preloadModelAssets(
  model: 'isnet_quint8' | 'isnet_fp16',
  includeWebGpuWasm: boolean,
  onProgress?: (loadedBytes: number, totalBytes: number) => void,
): Promise<void> {
  const cacheKey = `${model}:${includeWebGpuWasm ? 'gpu' : 'cpu'}`;
  if (completedPreloads.has(cacheKey)) {
    return Promise.resolve();
  }
  const existing = inflightPreloads.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = (async () => {
    const manifestUrl = new URL('resources.json', MODEL_PUBLIC_PATH).toString();
    const manifestResponse = await cachedModelFetch(manifestUrl);
    if (!manifestResponse.ok) {
      throw new Error(
        `Could not load model manifest (${manifestResponse.status}).`,
      );
    }
    const manifest = (await manifestResponse.json()) as ResourceManifest;

    const keysToFetch = [
      `/models/${model}`,
      '/onnxruntime-web/ort-wasm-simd-threaded.wasm',
      '/onnxruntime-web/ort-wasm-simd-threaded.mjs',
    ];
    if (includeWebGpuWasm) {
      keysToFetch.push(
        '/onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm',
        '/onnxruntime-web/ort-wasm-simd-threaded.jsep.mjs',
      );
    }

    const chunkJobs: Array<{ url: string; size: number }> = [];
    let totalBytes = 0;

    for (const resourceKey of keysToFetch) {
      const entry = manifest[resourceKey];
      if (!entry) {
        continue;
      }
      totalBytes += entry.size;
      for (const chunk of entry.chunks) {
        chunkJobs.push({
          url: new URL(chunk.name, MODEL_PUBLIC_PATH).toString(),
          size: chunk.offsets[1] - chunk.offsets[0],
        });
      }
    }

    let loadedBytes = 0;
    const concurrency = 4;
    let cursor = 0;

    async function workerLoop(): Promise<void> {
      while (cursor < chunkJobs.length) {
        const index = cursor;
        cursor += 1;
        const job = chunkJobs[index];
        const res = await cachedModelFetch(job.url);
        if (!res.ok) {
          throw new Error(`Failed to fetch model chunk (${res.status}).`);
        }
        // Consume body so transfer completes and cache entry is complete
        await res.arrayBuffer();
        loadedBytes += job.size;
        onProgress?.(Math.min(loadedBytes, totalBytes), totalBytes);
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(concurrency, chunkJobs.length) }, () =>
        workerLoop(),
      ),
    );
    completedPreloads.add(cacheKey);
  })().finally(() => {
    inflightPreloads.delete(cacheKey);
  });

  inflightPreloads.set(cacheKey, promise);
  return promise;
}
