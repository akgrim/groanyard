/* Saved games on this device (Dec 3, Artur). One solo slot and one online-host slot, in localStorage.
   Nothing leaves the device. A save is used up when it is resumed (no save-scumming a bad round). */
import type { World } from '../sim/types';
import type { GMap } from '../sim';

export type SaveKind = 'solo' | 'host';
export interface SavedGame {
  format: 1; kind: SaveKind; app: string; savedAt: number;
  mapId: string; map?: GMap; seed: number; round: number;
  world: World;
  /** online saves: who sat in each player slot when the host saved */
  roster?: { name: string; crew: number }[];
  /** AR: which player slot was mine when this online save was made (each player gets their own copy) */
  mine?: number;
}
const KEY = (k: SaveKind) => 'groanyard_save_' + k;

export function putSave(s: SavedGame): boolean {
  try { localStorage.setItem(KEY(s.kind), JSON.stringify(s)); return true; } catch { return false; }
}
export function getSave(kind: SaveKind): SavedGame | null {
  try {
    const raw = localStorage.getItem(KEY(kind)); if (!raw) return null;
    const s = JSON.parse(raw) as SavedGame;
    return s && s.format === 1 && s.world && Array.isArray(s.world.players) ? s : null;
  } catch { return null; }
}
/** AR: resuming someone else's copy: I host it, so my saved player moves into slot 0 (ids stay put) */
export function takeSlot(w: World, mine: number) {
  if (!(mine > 0) || !w.players[mine]) return;
  const a = w.players[0] as any, b = w.players[mine] as any, ida = a.id, idb = b.id;
  w.players[0] = b; w.players[mine] = a; b.id = ida; a.id = idb;
}
export function clearSave(kind: SaveKind) { try { localStorage.removeItem(KEY(kind)); } catch { /* private mode */ } }
export function describeSave(s: SavedGame, mapName: string) {
  const d = new Date(s.savedAt);
  return `Round ${s.round} on ${mapName} · saved ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}
