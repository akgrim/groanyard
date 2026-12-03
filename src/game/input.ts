/* Turns keyboard+mouse, twin-stick touch, and gamepads into one Cmd per tick.
   Button presses are latched until the next tick reads them, so a quick tap is never lost.
   Analog sticks are floating: they spawn exactly where the finger lands (left half = move,
   right half = aim). Knife on the right half is TAP, then TAP-SWIPE (see below). */
import { Cmd, World, makeCmd, autoShoot as pickAuto, autoRadius, AUTO_R_STILL, LosFn } from '../sim';

const QUICK_TAP_MS = 180;
const QUICK_TAP_PX = 16;
const SWIPE_WINDOW_MS = 300;
const SWIPE_PX = 26;
const SWIPE_FAST_MS = 160;

export class Input {
  layoutBases() { /* floating sticks spawn under the finger; no fixed rings */ }
  keys = new Set<string>();
  mouse = { x: 0, y: 0, down: false, active: false };
  sticks: Record<'move' | 'aim', null | { id: number; ox: number; oy: number; x: number; y: number }> = { move: null, aim: null };
  latch = { reload: false, swap: false, use: false, nade: false, sticky: false, clay: false, knife: false };
  knifeAim: number | null = null;
  useHeld = false; touchUse = false;
  lastAim = -Math.PI / 2;
  usingTouch: boolean; usingPad = false;
  autoShoot = true;
  autoR = AUTO_R_STILL;
  pauseRequested = false;
  sprintOn = false;
  private padPrev: boolean[] = [];
  private quickTapAt = 0;
  private swipeWatch: null | { id: number; ox: number; oy: number; t: number } = null;
  private downAt: Record<number, { t: number; x: number; y: number; slot: 'move' | 'aim' }> = {};

  constructor(private canvasHost: HTMLElement, private touchLayer: HTMLElement) {
    this.usingTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') { this.pauseRequested = true; return; }
      if (!this.keys.has(k)) {
        if (k === 'r') this.latch.reload = true;
        if (k === 'q' || k === 'tab') this.latch.swap = true;
        if (k === 'e' || k === 'f') this.latch.use = true;
        if (k === 'g') this.latch.nade = true;
        if (k === 't') this.latch.sticky = true;
        if (k === 'c') this.latch.clay = true;
        if (k === 'shift') this.sprintOn = !this.sprintOn;
      }
      this.keys.add(k); this.usingPad = false;
      if (k === ' ' || k === 'tab' || k.startsWith('arrow')) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });
    canvasHost.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { this.mouse.down = e.button === 0; this.mouse.active = true; this.usingTouch = false; this.usingPad = false; this.mouse.x = e.clientX; this.mouse.y = e.clientY; } });
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.active = true; } });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse') this.mouse.down = false; });
    canvasHost.addEventListener('contextmenu', e => e.preventDefault());

    touchLayer.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('.tbtn, #touch-actions')) return;
      const cluster = document.getElementById('touch-actions');
      if (cluster) { const b = cluster.getBoundingClientRect(), pad = 12; if (e.clientX >= b.left - pad && e.clientX <= b.right + pad && e.clientY >= b.top - pad && e.clientY <= b.bottom + pad) return; }
      e.preventDefault(); this.usingTouch = true;
      const slot: 'move' | 'aim' = e.clientX < innerWidth / 2 ? 'move' : 'aim';
      const now = performance.now();

      // TAP then TAP-SWIPE on the right half: a second touch within 300ms of a quick tap
      // starts swipe-watch. A fast short swipe (~26px in ≤160ms) is a knife. A slower hold
      // becomes a normal aim stick, so a tap followed by real aiming still works.
      if (slot === 'aim' && this.quickTapAt && now - this.quickTapAt < SWIPE_WINDOW_MS && !this.nadeIsArmed()) {
        this.swipeWatch = { id: e.pointerId, ox: e.clientX, oy: e.clientY, t: now };
        this.downAt[e.pointerId] = { t: now, x: e.clientX, y: e.clientY, slot };
        try { touchLayer.setPointerCapture(e.pointerId); } catch { /* fine */ }
        return;
      }

      if (this.sticks[slot]) return;
      // Floating stick: origin is exactly where the finger landed. No fixed-ring snap.
      this.sticks[slot] = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY };
      this.downAt[e.pointerId] = { t: now, x: e.clientX, y: e.clientY, slot };
      try { touchLayer.setPointerCapture(e.pointerId); } catch { /* fine */ }
    }, { passive: false });

    touchLayer.addEventListener('pointermove', e => {
      if (this.swipeWatch && this.swipeWatch.id === e.pointerId) {
        const dx = e.clientX - this.swipeWatch.ox, dy = e.clientY - this.swipeWatch.oy;
        const dist = Math.hypot(dx, dy);
        const dt = performance.now() - this.swipeWatch.t;
        if (dist >= SWIPE_PX && dt <= SWIPE_FAST_MS && !this.nadeIsArmed()) {
          this.latch.knife = true;
          this.knifeAim = Math.atan2(dy, dx);
          this.swipeWatch = null;
          this.quickTapAt = 0;
          return;
        }
        if (dt > SWIPE_FAST_MS) {
          // Convert the second touch into a normal floating aim stick.
          const w = this.swipeWatch;
          this.swipeWatch = null;
          if (!this.sticks.aim) this.sticks.aim = { id: w.id, ox: w.ox, oy: w.oy, x: e.clientX, y: e.clientY };
        }
        return;
      }
      for (const s of ['move', 'aim'] as const) {
        const st = this.sticks[s];
        if (st && st.id === e.pointerId) { st.x = e.clientX; st.y = e.clientY; }
      }
    });

    const end = (e: PointerEvent) => {
      if (this.swipeWatch && this.swipeWatch.id === e.pointerId) {
        // Second touch ended without a fast swipe: treat it as a new quick tap (window resets).
        const dt = performance.now() - this.swipeWatch.t;
        const dist = Math.hypot(e.clientX - this.swipeWatch.ox, e.clientY - this.swipeWatch.oy);
        if (dt <= QUICK_TAP_MS && dist < QUICK_TAP_PX) this.quickTapAt = performance.now();
        this.swipeWatch = null;
        delete this.downAt[e.pointerId];
        return;
      }
      for (const s of ['move', 'aim'] as const) {
        const st = this.sticks[s];
        if (st && st.id === e.pointerId) {
          const meta = this.downAt[e.pointerId];
          if (s === 'aim' && meta) {
            const dt = performance.now() - meta.t;
            const dist = Math.hypot(st.x - st.ox, st.y - st.oy);
            if (dt <= QUICK_TAP_MS && dist < QUICK_TAP_PX) this.quickTapAt = performance.now();
          }
          this.sticks[s] = null;
        }
      }
      delete this.downAt[e.pointerId];
    };
    touchLayer.addEventListener('pointerup', end);
    touchLayer.addEventListener('pointercancel', end);

    this.hold('t-use', () => { this.touchUse = true; this.latch.use = true; }, () => { this.touchUse = false; });
    this.hold('t-reload', () => { this.latch.reload = true; });
    this.hold('t-swap', () => { this.latch.swap = true; });
    this.hold('t-nade', () => { this.latch.nade = true; });
    this.hold('t-cling', () => { this.latch.sticky = true; });
    this.hold('t-clay', () => { this.latch.clay = true; });
    this.hold('t-sprint', () => { this.sprintOn = !this.sprintOn; this.syncSprintBtn(); });
    this.hold('t-auto', () => { /* wired in main / GameScene via click too */ });
  }

  private nadeIsArmed(): boolean {
    const gy = (window as any).__gy;
    try { return !!(gy && gy.sim && gy.sim().world.players[gy.me ? gy.me() : 0].nadeArmed); } catch { return false; }
  }

  syncSprintBtn() {
    const el = document.getElementById('t-sprint');
    if (el) el.classList.toggle('on', this.sprintOn);
  }

  private hold(id: string, down: () => void, up?: () => void) {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); el.classList.add('down'); down(); });
    const u = () => { el.classList.remove('down'); up && up(); };
    el.addEventListener('pointerup', u); el.addEventListener('pointercancel', u); el.addEventListener('pointerleave', u);
  }

  reset() {
    this.keys.clear(); this.mouse.down = false; this.sticks.move = this.sticks.aim = null;
    this.latch = { reload: false, swap: false, use: false, nade: false, sticky: false, clay: false, knife: false };
    this.touchUse = false; this.autoR = AUTO_R_STILL; this.swipeWatch = null; this.quickTapAt = 0; this.knifeAim = null;
  }
  tickAutoR(moving: boolean, dt: number) { this.autoR = autoRadius(this.autoR, moving, dt); }

  paintSticks() {
    for (const s of ['move', 'aim'] as const) {
      const st = this.sticks[s];
      const el = document.getElementById('stick-' + s);
      const base = document.getElementById('stick-' + s + '-base');
      if (!el) continue;
      if (!st) {
        el.classList.add('hidden');
        if (base) base.classList.remove('on');
        continue;
      }
      el.classList.remove('hidden');
      el.style.left = st.ox + 'px';
      el.style.top = st.oy + 'px';
      if (base) { base.classList.add('on'); base.style.left = st.ox + 'px'; base.style.top = st.oy + 'px'; }
      const knob = el.querySelector('.knob') as HTMLElement | null;
      if (knob) {
        const dx = st.x - st.ox, dy = st.y - st.oy, l = Math.hypot(dx, dy), max = 56;
        const k = l > max ? max / l : 1;
        knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      }
    }
    const aim = document.getElementById('stick-aim');
    if (aim) {
      const st = this.sticks.aim;
      const firing = !!(st && Math.hypot(st.x - st.ox, st.y - st.oy) > 56 * 0.45);
      aim.classList.toggle('firing', firing);
    }
  }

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
      if (pressed(10)) this.sprintOn = !this.sprintOn; // left stick click
      if (pressed(9)) this.pauseRequested = true;
      this.padPrev = gp.buttons.map(b => b.pressed);
      break;
    }
    if (this.latch.knife && this.knifeAim != null) { aim = this.knifeAim; aimed = true; }
    if (aimed && assisted && assist) aim = assist(aim);
    const armed = !!(world && world.players[pid] && world.players[pid].nadeArmed);
    if (this.autoShoot && world && !armed && !this.latch.knife) {
      const autoAiming = stickAiming || padAiming || (this.mouse.active && !this.usingTouch && !this.usingPad);
      const r = pickAuto(world, pid, aim, autoAiming, this.autoR, los);
      if (r.fire) { aim = r.aim; aimed = true; fire = true; }
    }
    if (aimed) this.lastAim = aim;
    const cookAim = !this.latch.knife && (this.mouse.down || stickAiming || padAiming);
    let power = 70;
    if (a) {
      const l = Math.hypot(a.x - a.ox, a.y - a.oy);
      power = Math.max(30, Math.min(100, (l / R) * 100));
    }
    const cmd = makeCmd(mx, my, aim, fire && !armed && !this.latch.knife, use || this.latch.use, this.latch.reload, this.latch.swap, this.latch.nade, cookAim, power, this.latch.sticky, this.latch.clay, this.latch.knife, this.sprintOn);
    this.latch = { reload: false, swap: false, use: false, nade: false, sticky: false, clay: false, knife: false };
    this.knifeAim = null;
    return cmd;
  }
}
