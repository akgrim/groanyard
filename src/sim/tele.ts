/* Pack-a-Lunch teleporter — Kino der Toten flow, values from
   ZM/Maps/Kino der Toten/maps/zombie_theater_teleporter.gsc. See SOURCES.md. */

export const PAP_ROOM_SECONDS = 30;
/** After the trip returns, teleport_core_think does wait(90) then clears the link flags. */
export const TELE_COOLDOWN = 90;
/** level.teleport_delay */
export const TELE_DELAY = 1.8;
/** level.teleport_cost = 0 (Kino is free to ride; Der Riese pads are 1500). */
export const TELE_COST = 0;
/** teleport_nuke(..., 300) range, in game units. */
export const TELE_NUKE_RANGE = 300;
/** randomint(100) > 24 → 75% chance of an eeroom detour on the way back. */
export const EEROOM_CHANCE = 0.75;
/** wait(4) in the eeroom (comment: originally 2.5). */
export const EEROOM_SECONDS = 4;
/** RandomInt(100) > 65 → ~30% chance a power-up drops in the eeroom. */
export const EEROOM_DROP_CHANCE = 0.30;
/** Use/link hold is a top-down convenience; the GSC triggers are instant. */
export const TELE_LINK_HOLD = 0.8;
export const TELE_RADIUS = 52;

export interface TeleSpot { f: number; x: number; y: number; cx: number; cy: number; /** AS: size multiplier, angle (radians) */ m?: number; ang?: number }

export type TelePhase = 'idle' | 'await_pad' | 'ready' | 'windup' | 'away' | 'eeroom' | 'cooldown';

export interface TeleState {
  phase: TelePhase;
  t: number;
  hold: number;
  owner: number;
  /** link pads done this cycle (bit i = level.telePads[i]) */
  pads?: number;
}

export function freshTele(): TeleState { return { phase: 'idle', t: 0, hold: 0, owner: -1, pads: 0 }; }

export function nearSpot(s: TeleSpot | null | undefined, f: number, x: number, y: number, r = TELE_RADIUS): boolean {
  return !!s && s.f === f && Math.hypot(s.x - x, s.y - y) < r * (s.m || 1);
}

/** When Film Feels are complete, the 90s cooldown is skipped and the booth can be used again after re-link...
    actually the brief says NO COOLDOWN — stay ready / skip cooldown entirely. We skip cooldown and leave the link up. */
export function teleCooldown(feelDone: boolean): number {
  return feelDone ? 0 : TELE_COOLDOWN;
}
