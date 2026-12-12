/**
 * Lightweight IndexedDB persistence for in-flight receipt extraction jobs.
 * Ensures that if a user refreshes mid-extraction, unfinished uploads and
 * sample batches automatically resume instead of being lost.
 */

export interface PersistedPendingJob {
  id: string;
  fileName: string;
  fileType: string;
  defaultPayer?: string;
  /** For sample receipts, we can store URL immediately before even preparing bytes */
  sampleUrl?: string;
  /** For user-uploaded files, we persist prepared data URLs & hash */
  fileHash?: string;
  imageDataUrl?: string;
  thumbnailDataUrl?: string;
  textHint?: string;
  createdAt: number;
}

const DB_NAME = "tallybook_jobs_db";
const STORE_NAME = "pending_jobs";
const DB_VERSION = 1;
const JOB_TTL_MS = 6 * 60 * 60 * 1000;

function openJobsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    req.onblocked = () => reject(new Error("IndexedDB open blocked"));
  });
}

function awaitTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB tx error"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB tx aborted"));
  });
}

export async function savePendingJobs(jobs: PersistedPendingJob[]): Promise<void> {
  if (jobs.length === 0) return;
  let db: IDBDatabase | null = null;
  try {
    db = await openJobsDb();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    for (const job of jobs) {
      store.put(job);
    }
    await awaitTx(tx);
  } catch {
    // Graceful no-op in restricted private browsing or quota limits
  } finally {
    db?.close();
  }
}

export async function removePendingJob(id: string): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openJobsDb();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(id);
    await awaitTx(tx);
  } catch {
    // Ignore storage errors
  } finally {
    db?.close();
  }
}

export async function loadPendingJobs(): Promise<PersistedPendingJob[]> {
  let db: IDBDatabase | null = null;
  try {
    db = await openJobsDb();
    const tx = db.transaction(STORE_NAME, "readwrite");
    const store = tx.objectStore(STORE_NAME);
    const list = await new Promise<PersistedPendingJob[]>((resolve, reject) => {
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as PersistedPendingJob[]) || []);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB getAll failed"));
    });

    const cutoff = Date.now() - JOB_TTL_MS;
    const valid: PersistedPendingJob[] = [];
    for (const j of list) {
      if (j.createdAt >= cutoff) {
        valid.push(j);
      } else {
        // Actively prune expired multi-MB blobs from IndexedDB
        store.delete(j.id);
      }
    }
    await awaitTx(tx);
    return valid.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

export async function clearPendingJobs(): Promise<void> {
  let db: IDBDatabase | null = null;
  try {
    db = await openJobsDb();
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    await awaitTx(tx);
  } catch {
    // Ignore storage errors
  } finally {
    db?.close();
  }
}
