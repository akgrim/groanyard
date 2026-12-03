/* Pack-a-Lunch teleporter (Keno / Kino flow). After power is on: link the stage booth
   to the lobby pad, ride to the Pack-a-Lunch room for 30 seconds, then return. The
   booth cools down for 60 seconds and must be linked again for the next trip.
   Zombies cannot use it. A gun left in the machine is lost on the ride back. */

export const PAP_ROOM_SECONDS = 30;
export const TELE_COOLDOWN = 60;
export const TELE_LINK_HOLD = 0.8;
export const TELE_RADIUS = 52;

export interface TeleSpot { f: number; x: number; y: number; cx: number; cy: number }

export type TelePhase = 'idle' | 'await_pad' | 'ready' | 'away' | 'cooldown';

export interface TeleState {
  phase: TelePhase;
  t: number;
  hold: number;
  /** Who started the current link / trip. */
  owner: number;
}

export function freshTele(): TeleState { return { phase: 'idle', t: 0, hold: 0, owner: -1 }; }

export function nearSpot(s: TeleSpot | null | undefined, f: number, x: number, y: number, r = TELE_RADIUS): boolean {
  return !!s && s.f === f && Math.hypot(s.x - x, s.y - y) < r;
}
