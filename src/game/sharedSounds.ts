/* Shared sounds: sounds the admin published to a small free Cloudflare Worker (shared-sounds/worker.js) that every
   player's game downloads. OFF until public/shared-sounds-config.json has a "url" (SHARED_SOUNDS_SETUP.md).
   Rank: this device's own admin upload > shared > built-in. Files are cached on the device by content id, so a
   player downloads each file once and the game still has them offline. Nothing secret is in this file: the admin
   secret is typed once into the admin Sound settings and kept in that browser's localStorage only. */
import * as AU from './audio';

export interface SharedEntry { slot: string; name: string; id: string; size: number; type: string }
export interface SharedFile extends SharedEntry { data: ArrayBuffer }
const DB = 'gy-shared', STORE = 'files', SECRET_KEY = 'gy-shared-secret', ON_KEY = 'gy-shared-publish';
export const MAX_SHARED_BYTES = 8 * 1024 * 1024;

let base = '', started = false, lastManifest: SharedEntry[] = [], status = 'off';
export const sharedUrl = () => base;
export const sharedConfigured = () => !!base;
export const sharedStatus = () => status;
export const sharedManifest = () => lastManifest;

/** What to download, keep and forget given the server's list and what this device already holds. Pure, tested. */
export function planSync(remote: SharedEntry[], have: { slot: string; name: string; id: string }[]) {
  const key = (e: { slot: string; name: string }) => e.slot + '/' + e.name, held = new Map(have.map(h => [key(h), h.id]));
  const want = new Set(remote.map(key));
  return {
    fetch: remote.filter(r => held.get(key(r)) !== r.id),
    keep: remote.filter(r => held.get(key(r)) === r.id),
    drop: have.filter(h => !want.has(key(h)))
  };
}
export function cleanBase(u: unknown): string {
  const s = typeof u === 'string' ? u.trim().replace(/\/+$/, '') : '';
  return /^https:\/\/[\w.-]+(:\d+)?(\/[\w./-]*)?$/.test(s) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(s) ? s : '';
}

function open(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'key' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), q = fn(t.objectStore(STORE)); let out: any;
    if (q) q.onsuccess = () => { out = q.result; };
    t.oncomplete = () => { db.close(); res(out); }; t.onerror = () => { db.close(); rej(t.error); };
  });
}
const cached = () => tx<(SharedFile & { key: string })[]>('readonly', s => s.getAll()).then(a => a || []).catch(() => []);
const putCached = (f: SharedFile) => tx('readwrite', s => s.put({ ...f, key: f.slot + '/' + f.name }));
const delCached = (slot: string, name: string) => tx('readwrite', s => s.delete(slot + '/' + name));

async function timed(url: string, init: RequestInit = {}, ms = 8000): Promise<Response> {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, { ...init, signal: ac.signal }); } finally { clearTimeout(t); }
}

/** Apply the server's list: download what is new, forget what was removed, hand the result to the audio engine. */
export async function syncShared(): Promise<boolean> {
  if (!base) return false;
  try {
    const r = await timed(base + '/manifest', { cache: 'no-cache' });
    if (!r.ok) throw new Error('manifest ' + r.status);
    const man = await r.json(); const remote: SharedEntry[] = Array.isArray(man?.files) ? man.files.filter((f: any) => f && typeof f.slot === 'string' && typeof f.name === 'string' && typeof f.id === 'string' && f.size <= MAX_SHARED_BYTES) : [];
    lastManifest = remote;
    const have = await cached(), plan = planSync(remote, have);
    for (const d of plan.drop) await delCached(d.slot, d.name).catch(() => {});
    for (const e of plan.fetch) {
      const fr = await timed(`${base}/file/${e.slot}/${e.name}?v=${e.id}`, {}, 20000);
      if (!fr.ok) continue; const data = await fr.arrayBuffer(); if (data.byteLength > MAX_SHARED_BYTES) continue;
      await putCached({ ...e, data }).catch(() => {});
    }
    await applyCached(); status = 'on (' + remote.length + ' files)'; return true;
  } catch (e) { status = 'offline, using saved copies'; return false; }
}
async function applyCached() {
  const list = (await cached()).map(f => ({ id: f.id, slot: f.slot, name: f.name, data: f.data }));
  await AU.setSharedFiles(list);
}
/** Call once at startup. Plays from saved copies straight away, then refreshes from the network in the background. */
export async function initShared(): Promise<void> {
  if (started) return; started = true;
  try {
    const r = await fetch('./shared-sounds-config.json', { cache: 'no-store' });
    base = cleanBase((await r.json())?.url);
  } catch { base = ''; }
  if (!base) { status = 'off'; return; }
  await applyCached().catch(() => {});
  syncShared().catch(() => {});
}
/** Test hook: point the client at a worker without the config file. */
export function __setSharedBase(u: string) { base = cleanBase(u); started = true; }

/* ---------- admin side (secret lives in this browser only) ---------- */
export const getSecret = () => { try { return localStorage.getItem(SECRET_KEY) || ''; } catch { return ''; } };
export const setSecret = (s: string) => { try { s ? localStorage.setItem(SECRET_KEY, s) : localStorage.removeItem(SECRET_KEY); } catch { /* private mode */ } };
export const publishOn = () => { try { return localStorage.getItem(ON_KEY) !== '0'; } catch { return true; } };
export const setPublishOn = (v: boolean) => { try { localStorage.setItem(ON_KEY, v ? '1' : '0'); } catch { /* */ } };
export const canPublish = () => !!base && !!getSecret() && publishOn();
const auth = () => ({ authorization: 'Bearer ' + getSecret() });
async function admin(path: string, method: string, body?: BodyInit, extra: Record<string, string> = {}): Promise<{ ok: boolean; msg: string }> {
  if (!base) return { ok: false, msg: 'Shared sounds are not set up yet (SHARED_SOUNDS_SETUP.md).' };
  try {
    const r = await timed(base + path, { method, body, headers: { ...auth(), ...extra } }, 30000);
    if (r.ok) return { ok: true, msg: '' };
    const t = await r.text().catch(() => '');
    return { ok: false, msg: r.status === 401 ? 'Wrong admin secret.' : r.status === 503 ? 'The worker has no admin secret yet.' : (t || 'Server said ' + r.status).slice(0, 120) };
  } catch { return { ok: false, msg: 'Could not reach the shared-sounds server.' }; }
}
export const verifySecret = () => admin('/verify', 'POST');
export const publishFile = (slot: string, name: string, data: ArrayBuffer) => admin(`/sounds/${slot}/${name}`, 'PUT', data);
export const unpublishSlot = (slot: string) => admin(`/sounds/${slot}`, 'DELETE');
export const unpublishAll = () => admin('/sounds', 'DELETE', undefined, { 'x-confirm': 'all' });
/** Make the shared copy of one slot match this device's uploads: add / replace first, then drop names that are gone (never a silent gap). */
export async function mirrorSlot(slot: string, local: { name: string; data: ArrayBuffer }[]): Promise<{ ok: boolean; msg: string }> {
  if (!canPublish()) return { ok: true, msg: '' };
  for (const f of local) { const r = await publishFile(slot, f.name, f.data); if (!r.ok) return r; }
  const keep = new Set(local.map(f => f.name));
  for (const e of lastManifest.filter(e => e.slot === slot && !keep.has(e.name))) { const r = await admin(`/sounds/${slot}/${e.name}`, 'DELETE'); if (!r.ok) return r; }
  await syncShared();
  return { ok: true, msg: 'Shared with everyone.' };
}
