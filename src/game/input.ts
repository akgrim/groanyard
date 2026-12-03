/* Turns keyboard+mouse, twin-stick touch, and gamepads into one Cmd per tick.
   Button presses are latched until the next tick reads them, so a quick tap is never lost. */
import { Cmd, makeCmd } from '../sim';

export class Input {
  keys = new Set<string>();
  mouse = { x: 0, y: 0, down: false, active: false };
  sticks: Record<'move' | 'aim', null | { id: number; ox: number; oy: number; x: number; y: number }> = { move: null, aim: null };
  latch = { reload: false, swap: false, use: false };
  useHeld = false; touchUse = false;
  lastAim = -Math.PI / 2;
  usingTouch: boolean; usingPad = false;
  pauseRequested = false;
  private padPrev: boolean[] = [];

  constructor(private canvasHost: HTMLElement, private touchLayer: HTMLElement) {
    this.usingTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') { this.pauseRequested = true; return; }
      if (!this.keys.has(k)) { if (k === 'r') this.latch.reload = true; if (k === 'q' || k === 'tab') this.latch.swap = true; if (k === 'e' || k === 'f') this.latch.use = true; }
      this.keys.add(k); this.usingPad = false;
      if (k === ' ' || k === 'tab' || k.startsWith('arrow')) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });
    canvasHost.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { this.mouse.down = e.button === 0; this.mouse.active = true; this.usingTouch = false; this.usingPad = false; this.mouse.x = e.clientX; this.mouse.y = e.clientY; } });
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.active = true; } });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse') this.mouse.down = false; });
    canvasHost.addEventListener('contextmenu', e => e.preventDefault());
    // touch twin sticks: left half moves, right half aims (and fires past the middle)
    touchLayer.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('.tbtn')) return;
      e.preventDefault(); this.usingTouch = true;
      const slot = e.clientX < innerWidth / 2 ? 'move' : 'aim';
      if (this.sticks[slot]) return;
      this.sticks[slot] = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
      try { touchLayer.setPointerCapture(e.pointerId); } catch { /* fine */ }
    }, { passive: false });
    touchLayer.addEventListener('pointermove', e => { for (const s of ['move', 'aim'] as const) { const st = this.sticks[s]; if (st && st.id === e.pointerId) { st.x = e.clientX; st.y = e.clientY; } } });
    const end = (e: PointerEvent) => { for (const s of ['move', 'aim'] as const) { const st = this.sticks[s]; if (st && st.id === e.pointerId) this.sticks[s] = null; } };
    touchLayer.addEventListener('pointerup', end); touchLayer.addEventListener('pointercancel', end);
    this.hold('t-use', () => { this.touchUse = true; this.latch.use = true; }, () => { this.touchUse = false; });
    this.hold('t-reload', () => { this.latch.reload = true; });
    this.hold('t-swap', () => { this.latch.swap = true; });
  }
  private hold(id: string, down: () => void, up?: () => void) {
    const el = document.getElementById(id)!;
    el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); down(); });
    const u = () => { el.classList.remove('down'); up && up(); };
    el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('pointerleave', u);
  }
  reset() { this.keys.clear(); this.mouse.down = false; this.sticks.move = this.sticks.aim = null; this.latch = { reload: false, swap: false, use: false }; this.touchUse = false; }

  /** Build this tick's command. playerScreen = player position on screen (for mouse aim). assist = optional aim-assist function. */
  sample(playerScreen: { x: number; y: number }, assist?: (a: number) => number): Cmd {
    let mx = 0, my = 0, fire = false, aim = this.lastAim, aimed = false, assisted = false;
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft')) mx -= 1; if (k.has('d') || k.has('arrowright')) mx += 1;
    if (k.has('w') || k.has('arrowup')) my -= 1; if (k.has('s') || k.has('arrowdown')) my += 1;
    if (this.mouse.active && !this.usingTouch && !this.usingPad) { aim = Math.atan2(this.mouse.y - playerScreen.y, this.mouse.x - playerScreen.x); aimed = true; fire = this.mouse.down; }
    if (k.has(' ')) fire = true;
    let use = k.has('e') || k.has('f') || this.touchUse;
    // touch sticks
    const R = 56;
    const m = this.sticks.move;
    if (m) { const dx = m.x - m.ox, dy = m.y - m.oy, l = Math.hypot(dx, dy); if (l > 6) { const s = Math.min(1, l / R); mx = dx / l * s; my = dy / l * s; } }
    const a = this.sticks.aim;
    if (a) { const dx = a.x - a.ox, dy = a.y - a.oy, l = Math.hypot(dx, dy); if (l > 10) { aim = Math.atan2(dy, dx); aimed = true; assisted = true; fire = l > R * 0.55; } }
    // gamepad
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
      const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0), rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
      const btn = (i: number) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4);
      const pressed = (i: number) => btn(i) && !this.padPrev[i];
      if (lx || ly || rx || ry || gp.buttons.some(b => b.pressed)) { this.usingPad = true; }
      if (lx || ly) { mx = lx; my = ly; }
      if (Math.hypot(rx, ry) > 0.3) { aim = Math.atan2(ry, rx); aimed = true; assisted = true; }
      if (btn(7) || btn(5)) fire = true;
      if (btn(0)) use = true;
      if (pressed(0)) this.latch.use = true;
      if (pressed(2)) this.latch.reload = true;
      if (pressed(3)) this.latch.swap = true;
      if (pressed(9)) this.pauseRequested = true;
      this.padPrev = gp.buttons.map(b => b.pressed);
      break;
    }
    if (aimed && assisted && assist) aim = assist(aim);
    if (aimed) this.lastAim = aim;
    // a latched tap counts as "held" for this one tick so a quick press still buys
    const cmd = makeCmd(mx, my, aim, fire, use || this.latch.use, this.latch.reload, this.latch.swap);
    this.latch = { reload: false, swap: false, use: false };
    return cmd;
  }
}
