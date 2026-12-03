/* State hash (FNV-1a over the world as JSON, without the per-tick events list).
   Two machines that ran the same commands must print the same hash. */
import { World } from './types';

export function hashString(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
export function worldJSON(w: World): string { return JSON.stringify(w, (k, v) => (k === 'events' ? undefined : v)); }
export function hashWorld(w: World): string { return hashString(worldJSON(w)); }
/** Deep copy for save/load or sending a snapshot (plain JSON round trip). */
export function cloneWorld(w: World): World { const c = JSON.parse(worldJSON(w)) as World; c.events = []; return c; }
