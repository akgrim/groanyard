/* Admin sound uploads, kept in this browser's IndexedDB only (database "gy-sounds"). */
export interface SoundFile { id: string; slot: string; name: string; orig: string; type: string; size: number; at: number; data: ArrayBuffer }
const DB = 'gy-sounds', STORE = 'files';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' }).createIndex('slot', 'slot'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), s = t.objectStore(STORE), q = fn(s); let out: any;
    if (q) q.onsuccess = () => { out = q.result; };
    t.oncomplete = () => { db.close(); res(out); }; t.onerror = () => { db.close(); rej(t.error); };
  });
}
export const allSounds = () => tx<SoundFile[]>('readonly', s => s.getAll()).then(a => a || []).catch(() => [] as SoundFile[]);
export const putSound = (f: SoundFile) => tx('readwrite', s => s.put(f));
export const deleteSound = (id: string) => tx('readwrite', s => s.delete(id));
export async function clearSlot(slot: string) { for (const f of await allSounds()) if (f.slot === slot) await deleteSound(f.id); }
export async function clearAllSounds() { await tx('readwrite', s => s.clear()); }
