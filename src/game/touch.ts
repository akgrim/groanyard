/* Floating twin sticks, independent of the DOM so they can be unit tested.
   Rules:
   - Each finger is tracked by its pointer id from down to up/cancel.
   - Left half of the screen = move stick, right half = aim stick; the stick's centre is where the finger lands.
   - A new finger on a side that already has a stick takes the stick over (so a lost "up" can never leave a stick stuck).
   - Knife: a quick tap on the right half, then within 300 ms a second touch that swipes >= 26 px in <= 160 ms.
     The second touch is also a normal aim stick right away, so tap-then-hold still aims. */
export const STICK_R = 56;
export const QUICK_TAP_MS = 180;
export const QUICK_TAP_PX = 16;
export const SWIPE_WINDOW_MS = 300;
export const SWIPE_PX = 26;
export const SWIPE_FAST_MS = 160;
export const DEAD_MOVE = 6;
export const DEAD_AIM = 10;

export type Slot = 'move' | 'aim';
export interface Stick { id: number; ox: number; oy: number; x: number; y: number; t0: number }

import { zoneFor, Rect } from './touchLayout';

export class TouchSticks {
  move: Stick | null = null;
  aim: Stick | null = null;
  width = 1; height = 1;
  /** custom joystick detection zones (viewport fractions); null = left half / right half */
  zones: { move: Rect; aim: Rect } | null = null;
  knife: number | null = null;      // latched knife angle until consumed
  private quickTapAt = -1e9;
  /** Called on every quick tap on the aim side (the input layer turns two of them into an AUTO toggle). */
  onQuickTap: (t: number) => void = () => {};
  private swipe: null | { id: number; ox: number; oy: number; t: number } = null;
  /** Taps on the right half (no swipe) can be counted by the game, e.g. for the menu. */
  taps = 0;
  canKnife: () => boolean = () => true;

  slotOf(id: number): Slot | null { return this.move?.id === id ? 'move' : this.aim?.id === id ? 'aim' : null; }
  active(): number { return (this.move ? 1 : 0) + (this.aim ? 1 : 0); }

  down(id: number, x: number, y: number, t: number) {
    this.release(id); // a repeated id means we missed its end; start clean
    const slot: Slot | null = this.zones ? zoneFor(this.zones, x / this.width, y / Math.max(1, this.height)) : x < this.width / 2 ? 'move' : 'aim';
    if (!slot) return;
    this[slot] = { id, ox: x, oy: y, x, y, t0: t };
    if (slot === 'aim') {
      if (t - this.quickTapAt < SWIPE_WINDOW_MS && this.canKnife()) this.swipe = { id, ox: x, oy: y, t };
      else this.swipe = null;
    }
  }
  moveTo(id: number, x: number, y: number, t: number) {
    const s = this.slotOf(id); if (!s) return;
    const st = this[s]!; st.x = x; st.y = y;
    const w = this.swipe;
    if (w && w.id === id) {
      const dx = x - w.ox, dy = y - w.oy;
      if (t - w.t <= SWIPE_FAST_MS && Math.hypot(dx, dy) >= SWIPE_PX) {
        if (this.canKnife()) this.knife = Math.atan2(dy, dx);
        this.swipe = null; this.quickTapAt = -1e9;
      } else if (t - w.t > SWIPE_FAST_MS) this.swipe = null;
    }
  }
  up(id: number, x: number, y: number, t: number) {
    const s = this.slotOf(id);
    if (s === 'aim') {
      const st = this.aim!;
      st.x = x; st.y = y;
      if (t - st.t0 <= QUICK_TAP_MS && Math.hypot(st.x - st.ox, st.y - st.oy) < QUICK_TAP_PX) { this.quickTapAt = t; this.taps++; this.onQuickTap(t); }
    }
    this.release(id);
  }
  /** pointercancel / lost capture: drop the stick, no tap, no knife. */
  cancel(id: number) { this.release(id); }
  private release(id: number) {
    if (this.move?.id === id) this.move = null;
    if (this.aim?.id === id) this.aim = null;
    if (this.swipe?.id === id) this.swipe = null;
  }
  reset() { this.move = this.aim = null; this.swipe = null; this.knife = null; this.quickTapAt = -1e9; }

  /** Stick output: x, y in -1..1 (length capped at 1), and the raw length in px. */
  vec(slot: Slot): { x: number; y: number; len: number } {
    const st = this[slot]; if (!st) return { x: 0, y: 0, len: 0 };
    const dx = st.x - st.ox, dy = st.y - st.oy, l = Math.hypot(dx, dy);
    if (l < (slot === 'move' ? DEAD_MOVE : DEAD_AIM)) return { x: 0, y: 0, len: l };
    const s = Math.min(1, l / STICK_R);
    return { x: dx / l * s, y: dy / l * s, len: l };
  }
  takeKnife(): number | null { const k = this.knife; this.knife = null; return k; }
}
