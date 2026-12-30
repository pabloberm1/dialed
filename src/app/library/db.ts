// Where faces live: IndexedDB (images make faces too big for localStorage's ~5 MB), behind a tiny
// key-value interface so the library can fall back to memory when IndexedDB is blocked or full,
// and so tests can run without a browser.

export interface KV {
  /** False for the in-memory fallback: nothing survives a reload. */
  readonly persistent: boolean;
  get<T>(store: Store, key: string): Promise<T | undefined>;
  put(store: Store, key: string, value: unknown): Promise<void>;
  del(store: Store, key: string): Promise<void>;
}

export type Store = 'meta' | 'faces';

export class MemoryKV implements KV {
  readonly persistent = false;
  data: Record<Store, Map<string, unknown>> = { meta: new Map(), faces: new Map() };
  async get<T>(store: Store, key: string) { return structuredClone(this.data[store].get(key)) as T | undefined; }
  async put(store: Store, key: string, value: unknown) { this.data[store].set(key, structuredClone(value)); }
  async del(store: Store, key: string) { this.data[store].delete(key); }
}

const DB_NAME = 'dialed';
const DB_VERSION = 1;
const STORES: Store[] = ['meta', 'faces'];

function openDb(version: number | undefined, timeoutMs: number): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    let r: IDBOpenDBRequest;
    try {
      if (typeof indexedDB === 'undefined') throw new Error('IndexedDB is not available');
      r = version === undefined ? indexedDB.open(DB_NAME) : indexedDB.open(DB_NAME, version);
    } catch (e) {
      rej(e);
      return;
    }
    // Some private modes never answer; don't hang the app on it.
    const t = setTimeout(() => rej(new Error('IndexedDB did not open')), timeoutMs);
    r.onupgradeneeded = () => {
      for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
    };
    r.onsuccess = () => { clearTimeout(t); res(r.result); };
    r.onerror = () => { clearTimeout(t); rej(r.error ?? new Error('IndexedDB failed to open')); };
    r.onblocked = () => { clearTimeout(t); rej(new Error('IndexedDB is blocked by another tab')); };
  });
}
void DB_VERSION;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}

export class IdbKV implements KV {
  readonly persistent = true;
  private constructor(private db: IDBDatabase) {}

  /** Open the database; rejects where IndexedDB is missing, blocked or broken. */
  static async open(timeoutMs = 4000): Promise<IdbKV> {
    let db = await openDb(undefined, timeoutMs);
    // A database without our stores (made by an older or interrupted open): upgrade it in place.
    if (!STORES.every((s) => db.objectStoreNames.contains(s))) {
      const v = db.version + 1;
      db.close();
      db = await openDb(v, timeoutMs);
    }
    // Another tab upgrading the schema: let it; this tab keeps working in memory until reloaded.
    db.onversionchange = () => db.close();
    return new IdbKV(db);
  }

  private tx(store: Store, mode: IDBTransactionMode) {
    return this.db.transaction(store, mode).objectStore(store);
  }
  get<T>(store: Store, key: string): Promise<T | undefined> {
    return req(this.tx(store, 'readonly').get(key)) as Promise<T | undefined>;
  }
  put(store: Store, key: string, value: unknown): Promise<void> {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, 'readwrite');
      t.objectStore(store).put(value, key);
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error ?? new DOMException('Write aborted', 'AbortError'));
    });
  }
  del(store: Store, key: string): Promise<void> {
    return new Promise((res, rej) => {
      const t = this.db.transaction(store, 'readwrite');
      t.objectStore(store).delete(key);
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
    });
  }
}

export function isQuotaError(e: unknown): boolean {
  const n = (e as { name?: string })?.name ?? '';
  return n === 'QuotaExceededError' || n === 'NS_ERROR_DOM_QUOTA_REACHED' || /quota/i.test(String((e as Error)?.message ?? ''));
}
