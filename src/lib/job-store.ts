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
    req.onerror = () => reject(req.error);
  });
}

export async function savePendingJobs(jobs: PersistedPendingJob[]): Promise<void> {
  if (jobs.length === 0) return;
  try {
    const db = await openJobsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      for (const job of jobs) {
        store.put(job);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Graceful no-op in restricted private browsing
  }
}

export async function removePendingJob(id: string): Promise<void> {
  try {
    const db = await openJobsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage errors
  }
}

export async function loadPendingJobs(): Promise<PersistedPendingJob[]> {
  try {
    const db = await openJobsDb();
    const list = await new Promise<PersistedPendingJob[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as PersistedPendingJob[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    // Expire stale jobs older than 6 hours
    const cutoff = Date.now() - 6 * 60 * 60 * 1000;
    return list
      .filter((j) => j.createdAt >= cutoff)
      .sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function clearPendingJobs(): Promise<void> {
  try {
    const db = await openJobsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage errors
  }
}
