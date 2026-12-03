/* Title menu: panels on the big TV, and the hidden interrogation-chair egg.
   Egg: wiggle BOTH regular controls (A/D and ←/→, or two fingers side to side on the floor)
   to free each arm. With both free he stands up and walks the floor; walk back to the chair to sit. */
export type Panel = 'main' | 'play' | 'settings' | 'scores' | 'online' | 'account';
const PANELS: Panel[] = ['main', 'play', 'settings', 'scores', 'online', 'account'];
const $ = (id: string) => document.getElementById(id) as HTMLElement;

export const onPanel: Partial<Record<Panel, () => void>> = {};

export function showPanel(p: Panel) {
  for (const id of PANELS) $('tv-' + id)?.classList.toggle('hidden', id !== p);
  onPanel[p]?.();
}

/** Pure egg state machine, unit-tested. */
export interface EggState { arms: [number, number]; free: [boolean, boolean]; standing: boolean; x: number; away: boolean; lastDir: [number, number] }
export const ARM_NEED = 10;
export function newEgg(): EggState { return { arms: [0, 0], free: [false, false], standing: false, x: 0, away: false, lastDir: [0, 0] }; }
/** side 0 = left control, 1 = right control; dir = -1 / +1. Each direction reversal strains that arm. */
export function eggWiggle(s: EggState, side: 0 | 1, dir: number): 'strain' | 'snap' | 'stand' | null {
  if (s.standing || s.free[side] || !dir) return null;
  const d = Math.sign(dir);
  if (s.lastDir[side] !== d) {
    s.lastDir[side] = d;
    s.arms[side]++;
    if (s.arms[side] >= ARM_NEED) {
      s.free[side] = true;
      if (s.free[0] && s.free[1]) { s.standing = true; s.x = 0; s.away = false; return 'stand'; }
      return 'snap';
    }
    return 'strain';
  }
  return null;
}
/** Walk while standing. x is offset from the chair in px. Returns 'sit' when he walks back to the chair. */
export function eggWalk(s: EggState, dx: number, half: number): 'sit' | null {
  if (!s.standing) return null;
  s.x = Math.max(-half, Math.min(half, s.x + dx));
  if (Math.abs(s.x) > 90) s.away = true;
  if (s.away && Math.abs(s.x) < 14) { const n = newEgg(); Object.assign(s, n); return 'sit'; }
  return null;
}

export function initMenu() {
  ($('room-bg') as HTMLElement).style.backgroundImage = "url('./assets/hd/room_wide.jpg')";
  $('m-play').onclick = () => showPanel('play');
  $('m-settings').onclick = () => showPanel('settings');
  $('m-scores').onclick = () => showPanel('scores');
  $('m-online').onclick = () => showPanel('online');
  $('m-account').onclick = () => showPanel('account');
  for (const b of Array.from(document.querySelectorAll('.tvback'))) (b as HTMLElement).onclick = () => showPanel('main');

  const egg = newEgg();
  const mason = $('mason'), img = $('mason-img') as HTMLImageElement, floor = $('room-floor');
  const title = $('scr-title');
  const active = () => !title.classList.contains('hidden');
  const render = () => {
    mason.classList.toggle('free', egg.standing);
    mason.classList.toggle('seated', !egg.standing);
    mason.style.left = `calc(50% + ${egg.x}px)`;
    $('chair').classList.toggle('hidden', !egg.standing);
  };
  const fx = (r: ReturnType<typeof eggWiggle>, side: 0 | 1) => {
    if (!r) return;
    if (r === 'strain') { mason.classList.remove('strain'); void mason.offsetWidth; mason.classList.add('strain'); }
    if (r === 'snap' || r === 'stand') { const sn = mason.querySelector('.snap.' + (side ? 'r' : 'l')) as HTMLElement; sn.classList.remove('go'); void sn.offsetWidth; sn.classList.add('go'); }
    if (r === 'stand') { img.src = './assets/hd/mason_free.png'; render(); }
  };
  const sit = () => { img.src = './assets/hd/mason_seated.png'; mason.classList.remove('walking', 'flip'); render(); };
  const half = () => Math.max(60, floor.clientWidth / 2 - 70);
  const walk = (dx: number) => {
    if (!egg.standing) return;
    mason.classList.toggle('flip', dx < 0);
    mason.classList.add('walking');
    clearTimeout((mason as any)._w); (mason as any)._w = setTimeout(() => mason.classList.remove('walking'), 160);
    if (eggWalk(egg, dx, half()) === 'sit') sit(); else render();
  };
  // keyboard: A/D = left control, ←/→ = right control
  window.addEventListener('keydown', e => {
    if (!active() || (e.target as HTMLElement)?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    const map: Record<string, [0 | 1, number]> = { a: [0, -1], d: [0, 1], arrowleft: [1, -1], arrowright: [1, 1] };
    const m = map[k]; if (!m) return;
    if (egg.standing) walk(m[1] * 14); else fx(eggWiggle(egg, m[0], m[1]), m[0]);
  });
  // touch / mouse on the floor: left half = left control, right half = right control
  const last = new Map<number, number>();
  floor.addEventListener('pointerdown', e => { last.set(e.pointerId, e.clientX); try { floor.setPointerCapture(e.pointerId); } catch { /* ok */ } });
  floor.addEventListener('pointermove', e => {
    const lx = last.get(e.pointerId); if (lx == null) return;
    const dx = e.clientX - lx; if (Math.abs(dx) < 8) return;
    last.set(e.pointerId, e.clientX);
    if (egg.standing) { walk(dx); return; }
    const side: 0 | 1 = e.clientX < floor.clientWidth / 2 ? 0 : 1;
    fx(eggWiggle(egg, side, dx), side);
  });
  const up = (e: PointerEvent) => last.delete(e.pointerId);
  floor.addEventListener('pointerup', up); floor.addEventListener('pointercancel', up);
  render();
  (window as any).__gyEgg = egg;
}
