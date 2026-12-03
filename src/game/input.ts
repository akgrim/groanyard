/* Turns keyboard+mouse, twin-stick touch, and gamepads into one Cmd per tick.
   Button presses are latched until the next tick reads them, so a quick tap is never lost. */
import { Cmd, World, makeCmd, autoShoot as pickAuto, autoRadius, AUTO_R_STILL, LosFn } from '../sim';

export class Input {
  keys = new Set<string>();
  mouse = { x: 0, y: 0, down: false, active: false };
  sticks: Record<'move' | 'aim', null | { id: number; ox: number; oy: number; x: number; y: number }> = { move: null, aim: null };
  bases = { move: { x: 80, y: 0 }, aim: { x: 0, y: 0 } };
  latch = { reload: false, swap: false, use: false, nade: false, sticky: false, clay: false };
  useHeld = false; touchUse = false;
  lastAim = -Math.PI / 2;
  usingTouch: boolean; usingPad = false;
  autoShoot = true;
  autoR = AUTO_R_STILL;
  pauseRequested = false;
  private padPrev: boolean[] = [];

  constructor(private canvasHost: HTMLElement, private touchLayer: HTMLElement) {
    this.usingTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.layoutBases();
    addEventListener('resize', () => this.layoutBases());
    addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') { this.pauseRequested = true; return; }
      if (!this.keys.has(k)) { if (k === 'r') this.latch.reload = true; if (k === 'q' || k === 'tab') this.latch.swap = true; if (k === 'e' || k === 'f') this.latch.use = true; if (k === 'g') this.latch.nade = true; if (k === 't') this.latch.sticky = true; if (k === 'c') this.latch.clay = true; }
      this.keys.add(k); this.usingPad = false;
      if (k === ' ' || k === 'tab' || k.startsWith('arrow')) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });
    canvasHost.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { this.mouse.down = e.button === 0; this.mouse.active = true; this.usingTouch = false; this.usingPad = false; this.mouse.x = e.clientX; this.mouse.y = e.clientY; } });
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.active = true; } });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse') this.mouse.down = false; });
    canvasHost.addEventListener('contextmenu', e => e.preventDefault());
    // touch: left half moves, right half aims. A touch near a resting base snaps to it.
    // The bottom-centre action cluster is ignored so it never starts a stick.
    touchLayer.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('.tbtn, #touch-actions')) return;
      const cluster = document.getElementById('touch-actions');
      if (cluster) { const b = cluster.getBoundingClientRect(), pad = 12; if (e.clientX >= b.left - pad && e.clientX <= b.right + pad && e.clientY >= b.top - pad && e.clientY <= b.bottom + pad) return; }
      e.preventDefault(); this.usingTouch = true;
      const slot: 'move' | 'aim' = e.clientX < innerWidth / 2 ? 'move' : 'aim';
      if (this.sticks[slot]) return;
      const b = this.bases[slot];
      const snap = Math.hypot(e.clientX - b.x, e.clientY - b.y) < 96;
      const ox = snap ? b.x : e.clientX, oy = snap ? b.y : e.clientY;
      this.sticks[slot] = { id: e.pointerId, ox, oy, x: e.clientX, y: e.clientY };
      try { touchLayer.setPointerCapture(e.pointerId); } catch { /* fine */ }
    }, { passive: false });
    touchLayer.addEventListener('pointermove', e => { for (const s of ['move', 'aim'] as const) { const st = this.sticks[s]; if (st && st.id === e.pointerId) { st.x = e.clientX; st.y = e.clientY; } } });
    const end = (e: PointerEvent) => { for (const s of ['move', 'aim'] as const) { const st = this.sticks[s]; if (st && st.id === e.pointerId) this.sticks[s] = null; } };
    touchLayer.addEventListener('pointerup', end); touchLayer.addEventListener('pointercancel', end);
    this.hold('t-use', () => { this.touchUse = true; this.latch.use = true; }, () => { this.touchUse = false; });
    this.hold('t-reload', () => { this.latch.reload = true; });
    this.hold('t-swap', () => { this.latch.swap = true; });
    this.hold('t-nade', () => { this.latch.nade = true; });
    this.hold('t-cling', () => { this.latch.sticky = true; });
    this.hold('t-clay', () => { this.latch.clay = true; });
  }
  /** Resting thumb positions: lower left and lower right, clear of the centred action buttons. */
  layoutBases() {
    const padL = 28 + (parseInt(getComputedStyle(document.documentElement).getPropertyValue('env(safe-area-inset-left)')) || 0);
    const padR = 28 + (parseInt(getComputedStyle(document.documentElement).getPropertyValue('env(safe-area-inset-right)')) || 0);
    const padB = 36 + (parseInt(getComputedStyle(document.documentElement).getPropertyValue('env(safe-area-inset-bottom)')) || 0);
    const r = 64;
    this.bases.move = { x: Math.max(r + 8, padL + r), y: innerHeight - padB - r };
    this.bases.aim = { x: innerWidth - Math.max(r + 8, padR + r), y: innerHeight - padB - r };
    for (const s of ['move', 'aim'] as const) {
      const el = document.getElementById('stick-' + s + '-base');
      if (el) { el.style.left = this.bases[s].x + 'px'; el.style.top = this.bases[s].y + 'px'; }
    }
  }
  private hold(id: string, down: () => void, up?: () => void) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); down(); });
    const u = () => { el.classList.remove('down'); up && up(); };
    el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('pointerleave', u);
  }
  reset() { this.keys.clear(); this.mouse.down = false; this.sticks.move = this.sticks.aim = null; this.latch = { reload: false, swap: false, use: false, nade: false, sticky: false, clay: false }; this.touchUse = false; this.autoR = AUTO_R_STILL; }
  tickAutoR(moving: boolean, dt: number) { this.autoR = autoRadius(this.autoR, moving, dt); }

  /** Build this tick's command. playerScreen = player position on screen (for mouse aim). */
  sample(playerScreen: { x: number; y: number }, assist?: (a: number) => number, world?: World, pid = 0, los?: LosFn): Cmd {
    let mx = 0, my = 0, fire = false, aim = this.lastAim, aimed = false, assisted = false;
    const k = this.keys;
    if (k.has('a') || k.has('arrowleft')) mx -= 1; if (k.has('d') || k.has('arrowright')) mx += 1;
    if (k.has('w') || k.has('arrowup')) my -= 1; if (k.has('s') || k.has('arrowdown')) my += 1;
    if (this.mouse.active && !this.usingTouch && !this.usingPad) { aim = Math.atan2(this.mouse.y - playerScreen.y, this.mouse.x - playerScreen.x); aimed = true; fire = this.mouse.down; }
    if (k.has(' ')) fire = true;
    let use = k.has('e') || k.has('f') || this.touchUse;
    const R = 56;
    const m = this.sticks.move;
    if (m) { const dx = m.x - m.ox, dy = m.y - m.oy, l = Math.hypot(dx, dy); if (l > 6) { const s = Math.min(1, l / R); mx = dx / l * s; my = dy / l * s; } }
    const a = this.sticks.aim;
    let stickAiming = false;
    if (a) {
      const dx = a.x - a.ox, dy = a.y - a.oy, l = Math.hypot(dx, dy);
      if (l > 10) { aim = Math.atan2(dy, dx); aimed = true; assisted = true; stickAiming = true; if (!this.autoShoot) fire = l > R * 0.45; }
    }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let padAiming = false;
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
      const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0), rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
      const btn = (i: number) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4);
      const pressed = (i: number) => btn(i) && !this.padPrev[i];
      if (lx || ly || rx || ry || gp.buttons.some(b => b.pressed)) { this.usingPad = true; }
      if (lx || ly) { mx = lx; my = ly; }
      if (Math.hypot(rx, ry) > 0.3) { aim = Math.atan2(ry, rx); aimed = true; assisted = true; padAiming = true; }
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
    const armed = !!(world && world.players[pid] && world.players[pid].nadeArmed);
    if (this.autoShoot && world && !armed) {
      const autoAiming = stickAiming || padAiming || (this.mouse.active && !this.usingTouch && !this.usingPad);
      const r = pickAuto(world, pid, aim, autoAiming, this.autoR, los);
      if (r.fire) { aim = r.aim; aimed = true; fire = true; }
    }
    if (aimed) this.lastAim = aim;
    const cookAim = this.mouse.down || stickAiming || padAiming;
    let power = 70;
    if (a) {
      const l = Math.hypot(a.x - a.ox, a.y - a.oy);
      power = Math.max(30, Math.min(100, (l / R) * 100));
    }
    const cmd = makeCmd(mx, my, aim, fire && !armed, use || this.latch.use, this.latch.reload, this.latch.swap, this.latch.nade, cookAim, power, this.latch.sticky, this.latch.clay);
    this.latch = { reload: false, swap: false, use: false, nade: false, sticky: false, clay: false };
    return cmd;
  }
}
