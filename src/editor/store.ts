/* Editor autosave in IndexedDB (maps with background pictures are too big for localStorage). */
const DB = 'groanyard-editor', STORE = 'maps', KEY = 'autosave';
function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export async function saveAutosave(json: string): Promise<void> {
  const db = await open();
  await new Promise<void>((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put({ json, savedAt: Date.now() }, KEY); t.oncomplete = () => res(); t.onerror = () => rej(t.error); });
  db.close();
}
export async function loadAutosave(): Promise<{ json: string; savedAt: number } | null> {
  try {
    const db = await open();
    const v = await new Promise<any>((res, rej) => { const t = db.transaction(STORE, 'readonly'), q = t.objectStore(STORE).get(KEY); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); });
    db.close(); return v;
  } catch { return null; }
}
export async function clearAutosave(): Promise<void> {
  try { const db = await open(); await new Promise<void>(res => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).delete(KEY); t.oncomplete = () => res(); }); db.close(); } catch { /* ignore */ }
}
