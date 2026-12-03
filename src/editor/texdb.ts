/* Extra uploaded textures, kept in IndexedDB on this device. The map file also stores them. */
const DB = 'groanyard-tex';
const STORE = 'textures';

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export interface StoredTex { id: string; name: string; src: string; added: number }

export async function listStored(): Promise<StoredTex[]> {
  const db = await open();
  return new Promise((res, rej) => {
    const q = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
    q.onsuccess = () => res((q.result || []) as StoredTex[]);
    q.onerror = () => rej(q.error);
  });
}

export async function putStored(t: StoredTex) {
  const db = await open();
  return new Promise<void>((res, rej) => {
    const q = db.transaction(STORE, 'readwrite').objectStore(STORE).put(t);
    q.onsuccess = () => res();
    q.onerror = () => rej(q.error);
  });
}

export async function delStored(id: string) {
  const db = await open();
  return new Promise<void>((res, rej) => {
    const q = db.transaction(STORE, 'readwrite').objectStore(STORE).delete(id);
    q.onsuccess = () => res();
    q.onerror = () => rej(q.error);
  });
}

export function fileToDataURL(file: File, max = 2048): Promise<{ src: string; w: number; h: number; name: string }> {
  return new Promise((res, rej) => {
    const im = new Image();
    const url = URL.createObjectURL(file);
    im.onload = () => {
      const s = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * s)); c.height = Math.max(1, Math.round(im.height * s));
      c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res({ src: c.toDataURL('image/png'), w: c.width, h: c.height, name: file.name.replace(/\.[^.]+$/, '').slice(0, 24) || 'Texture' });
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read that picture.')); };
    im.src = url;
  });
}
