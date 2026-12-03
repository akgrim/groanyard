/* Tiny key-value store: IndexedDB in the browser, memory in tests (or if IndexedDB is blocked). */
export interface KV { get<T>(store: string, key: string): Promise<T | undefined>; put(store: string, key: string, v: unknown): Promise<void>; all<T>(store: string): Promise<T[]> }

export class MemKV implements KV {
  m = new Map<string, Map<string, unknown>>();
  private s(n: string) { let x = this.m.get(n); if (!x) { x = new Map(); this.m.set(n, x); } return x; }
  async get<T>(store: string, key: string) { return this.s(store).get(key) as T | undefined; }
  async put(store: string, key: string, v: unknown) { this.s(store).set(key, JSON.parse(JSON.stringify(v))); }
  async all<T>(store: string) { return [...this.s(store).values()] as T[]; }
}

export class IdbKV implements KV {
  private db: Promise<IDBDatabase>;
  constructor(name = 'groanyard-accounts', stores = ['users', 'scores']) {
    this.db = new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { for (const s of stores) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  private async tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
    const db = await this.db;
    return new Promise((res, rej) => { const q = fn(db.transaction(store, mode).objectStore(store)); q.onsuccess = () => res(q.result as T); q.onerror = () => rej(q.error); });
  }
  get<T>(store: string, key: string) { return this.tx<T | undefined>(store, 'readonly', s => s.get(key)); }
  async put(store: string, key: string, v: unknown) { await this.tx(store, 'readwrite', s => s.put(v, key)); }
  all<T>(store: string) { return this.tx<T[]>(store, 'readonly', s => s.getAll()); }
}

export function defaultKV(): KV {
  try { if (typeof indexedDB !== 'undefined') return new IdbKV(); } catch { /* blocked (private mode) */ }
  return new MemKV();
}
