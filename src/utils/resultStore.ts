const DB_NAME = 'ondoa-results-v1';
const STORE_NAME = 'blobs';
const DB_VERSION = 1;

interface PerformanceWithMemory extends Performance {
  memory?: {
    usedJSHeapSize: number;
    jsHeapSizeLimit: number;
  };
}

export function shouldSpillToIndexedDb(
  totalItems: number,
  estimatedMemoryBytes: number,
): boolean {
  if (totalItems > 12) {
    return true;
  }
  if (estimatedMemoryBytes > 64 * 1024 * 1024) {
    return true;
  }
  if (typeof performance !== 'undefined') {
    const perfMemory = (performance as PerformanceWithMemory).memory;
    if (
      perfMemory &&
      perfMemory.jsHeapSizeLimit > 0 &&
      perfMemory.usedJSHeapSize / perfMemory.jsHeapSizeLimit > 0.65
    ) {
      return true;
    }
  }
  return false;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openResultDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB is unavailable in this environment.'));
  }
  if (dbPromise) {
    return dbPromise;
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('Failed to open IndexedDB store.'));
    };
  });

  return dbPromise;
}

export async function putResultBlob(key: string, blob: Blob): Promise<void> {
  const db = await openResultDatabase();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Failed to store result blob.'));
  });
}

export async function getResultBlob(key: string): Promise<Blob | null> {
  const db = await openResultDatabase();
  return new Promise<Blob | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => {
      resolve(req.result instanceof Blob ? req.result : null);
    };
    req.onerror = () => reject(req.error ?? new Error('Failed to read result blob.'));
  });
}

export async function deleteResultBlob(key: string): Promise<void> {
  try {
    const db = await openResultDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to delete result blob.'));
    });
  } catch {
    // Best-effort cleanup
  }
}

export async function clearResultStore(): Promise<void> {
  try {
    const db = await openResultDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Failed to clear result store.'));
    });
  } catch {
    // Best-effort cleanup
  }
}
