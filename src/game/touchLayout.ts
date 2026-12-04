/* Per-device touch layout (Dec 3, Artur): where each action button sits, how big it is, and the two joystick
   detection zones. Saved in localStorage per orientation (portrait / landscape), so each phone keeps its own.
   No saved layout = the stock CSS layout and the stock zones (left half moves, right half aims). */
export interface Rect { x: number; y: number; w: number; h: number }          // viewport fractions 0..1
export interface BtnPos { x: number; y: number; s: number }                    // centre (fractions) + size scale
export interface TouchLayout { buttons: Record<string, BtnPos>; move: Rect; aim: Rect }
export type Orient = 'portrait' | 'landscape';

export const BUTTON_IDS = ['t-use', 't-reload', 't-nade', 't-swap', 't-sprint', 't-auto', 't-clay', 't-walkie'];
export const DEFAULT_ZONES: { move: Rect; aim: Rect } = { move: { x: 0, y: 0, w: 0.5, h: 1 }, aim: { x: 0.5, y: 0, w: 0.5, h: 1 } };
export const MIN_SCALE = 0.6, MAX_SCALE = 1.8;
const KEY = 'groanyard_touch_layout_v1';

export const orientNow = (): Orient => (innerHeight >= innerWidth ? 'portrait' : 'landscape');
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

export function cleanRect(r: Rect): Rect {
  const w = clamp(r.w, 0.1, 1), h = clamp(r.h, 0.1, 1);
  return { x: clamp(r.x, 0, 1 - w), y: clamp(r.y, 0, 1 - h), w, h };
}
export function loadAll(): Partial<Record<Orient, TouchLayout>> {
  try { const v = JSON.parse(localStorage.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
export function loadLayout(o: Orient = orientNow()): TouchLayout | null { return loadAll()[o] || null; }
export function saveLayout(o: Orient, l: TouchLayout) {
  const all = loadAll(); all[o] = { buttons: l.buttons, move: cleanRect(l.move), aim: cleanRect(l.aim) };
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* private mode */ }
}
export function resetLayout(o?: Orient) {
  if (!o) { try { localStorage.removeItem(KEY); } catch { /* */ } return; }
  const all = loadAll(); delete all[o]; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* */ }
}

/** Which stick a touch at (fx, fy) starts: null = outside both zones. Overlap goes to the nearer zone centre. */
export function zoneFor(z: { move: Rect; aim: Rect }, fx: number, fy: number): 'move' | 'aim' | null {
  const inR = (r: Rect) => fx >= r.x && fx <= r.x + r.w && fy >= r.y && fy <= r.y + r.h;
  const m = inR(z.move), a = inR(z.aim);
  if (m && a) {
    const d = (r: Rect) => Math.hypot(fx - (r.x + r.w / 2), fy - (r.y + r.h / 2));
    return d(z.move) <= d(z.aim) ? 'move' : 'aim';
  }
  return m ? 'move' : a ? 'aim' : null;
}

/** Put the buttons where the saved layout says (or back to the CSS layout). Called on start, resize and save. */
export function applyLayout() {
  const box = document.getElementById('touch-actions'); if (!box) return;
  const l = loadLayout();
  box.classList.toggle('custom', !!l);
  for (const id of BUTTON_IDS) {
    const b = document.getElementById(id) as HTMLElement | null; if (!b) continue;
    const p = l?.buttons[id];
    if (!l || !p) { b.style.removeProperty('left'); b.style.removeProperty('top'); b.style.removeProperty('transform'); continue; }
    b.style.left = (p.x * 100) + 'vw'; b.style.top = (p.y * 100) + 'vh';
    b.style.transform = `translate(-50%, -50%) scale(${clamp(p.s, MIN_SCALE, MAX_SCALE)})`;
  }
}
export function currentZones(): { move: Rect; aim: Rect } {
  const l = loadLayout(); return l ? { move: l.move, aim: l.aim } : DEFAULT_ZONES;
}
