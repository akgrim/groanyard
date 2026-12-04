/* Turns keyboard+mouse, twin-stick touch, and gamepads into one Cmd per tick.
   Button presses are latched until the next tick reads them, so a quick tap is never lost.
   Analog sticks are floating: they spawn exactly where the finger lands (left half = move,
   right half = aim). Knife on the right half is TAP, then TAP-SWIPE (see below). */
import { DoubleTap } from './doubleTap';
import { shapeStick } from '../sim/move';
import { Cmd, World, makeCmd, autoShoot as pickAuto, autoRadius, AUTO_R_STILL, LosFn } from '../sim';

import { TouchSticks, STICK_R } from './touch';
import { currentZones, DEFAULT_ZONES } from './touchLayout';

export class Input {
  layoutBases() { /* floating sticks spawn under the finger; no fixed rings */ }
  keys = new Set<string>();
  mouse = { x: 0, y: 0, down: false, active: false };
  touch = new TouchSticks();
  get sticks() { return { move: this.touch.move, aim: this.touch.aim }; }
  latch = { reload: false, swap: false, use: false, nade: false, clay: false, knife: false };
  knifeAim: number | null = null;
  useHeld = false; touchUse = false;
  lastAim = -Math.PI / 2;
  usingTouch: boolean; usingPad = false;
  autoShoot = true;
  /** Double-tap R / reload, USE while rebuilding a window, or the right stick (pad click or a double tap on the aim side) toggles AUTO. */
  private autoToggle = false; private dtR = new DoubleTap(); private dtUse = new DoubleTap(); private dtStick = new DoubleTap();
  /** Set by the game: true while the USE prompt is "Hold to rebuild the window". */
  repairing: () => boolean = () => false;
  takeAutoToggle() { const v = this.autoToggle; this.autoToggle = false; return v; }
  private dbl(d: DoubleTap, t = performance.now()) { if (d.tap(t)) this.autoToggle = true; }
  /** AL (Artur, Dec 4): double-tap USE = auto-use (windows + revives only), double-tap R = auto-reload,
   *  double-tap SWAP = auto-switch when the gun runs dry. AUTO (auto-shoot) stays on its button / right stick. */
  autoUse = false; autoReload = false; autoSwitch = false;
  private dtSwap = new DoubleTap();
  onAutoFlag: (name: string, on: boolean) => void = () => {};
  autoUsable: () => boolean = () => false;
  needsReload: () => 'empty' | 'partial' | null = () => null;
  canSwitch: () => boolean = () => false;
  private idleT = 0;
  private flag(d: DoubleTap, k: 'autoUse' | 'autoReload' | 'autoSwitch', label: string, t = performance.now()) { if (d.tap(t)) { this[k] = !this[k]; this.onAutoFlag(label, this[k]); } }
  private useTap(t?: number) { this.flag(this.dtUse, 'autoUse', 'Auto-use (windows + revive)', t); }
  autoR = AUTO_R_STILL;
  pauseRequested = false;
  sprintOn = false;
  /** When false (menu sitting, pause...), touches are ignored and sticks stay empty. */
  enabled = true;
  private padPrev: boolean[] = [];
  private ac = new AbortController();
  private btnPointers = new Map<number, () => void>();
  /** Counters for tests and the debug overlay. */
  stats = { downs: 0, ups: 0, cancels: 0, lost: 0, resets: 0, knives: 0 };

  private pausePrev = false;
  /** Start/Back on any pad toggles pause even while the game is paused (no Cmds are read then). */
  pollPadPause() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let on = false;
    for (const gp of pads) if (gp && gp.connected && ((gp.buttons[9] && gp.buttons[9].pressed) || (gp.buttons[8] && gp.buttons[8].pressed))) on = true;
    if (on && !this.pausePrev) this.pauseRequested = true;
    this.pausePrev = on;
    for (const gp of pads) if (gp && gp.connected) { this.padPrev[8] = !!gp.buttons[8]?.pressed; this.padPrev[9] = !!gp.buttons[9]?.pressed; }
  }
  constructor(private canvasHost: HTMLElement, private touchLayer: HTMLElement) {
    const sig = { signal: this.ac.signal };
    const opt = { signal: this.ac.signal, passive: false } as AddEventListenerOptions;
    this.usingTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.touch.canKnife = () => !this.nadeIsArmed();
    // two quick taps on the aim side (no swipe, so not the knife gesture) = double-tap the right thumbstick
    this.touch.onQuickTap = t => this.dbl(this.dtStick, t);
    addEventListener('keydown', e => {
      const t = e.target as HTMLElement | null;
      if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return; // typing a name or room code is not playing
      const k = e.key.toLowerCase();
      if (k === 'escape' || k === 'p') { this.pauseRequested = true; return; }
      if (!this.keys.has(k)) {
        if (k === 'r') { this.latch.reload = true; this.flag(this.dtR, 'autoReload', 'Auto-reload', e.timeStamp || performance.now()); }
        if (k === 'q' || k === 'tab') { this.latch.swap = true; this.flag(this.dtSwap, 'autoSwitch', 'Auto-switch on empty', e.timeStamp || performance.now()); }
        if (k === 'e' || k === 'f') { this.latch.use = true; this.useTap(e.timeStamp || performance.now()); }
        if (k === 'g') this.latch.nade = true;
        if (k === 'c') this.latch.clay = true;
        if (k === 'shift') this.sprintOn = !this.sprintOn;
      }
      this.keys.add(k); this.usingPad = false;
      if (k === ' ' || k === 'tab' || k.startsWith('arrow')) e.preventDefault();
    }, sig);
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()), sig);
    // anything that can swallow a finger's "up": drop every stick and button
    addEventListener('blur', () => this.reset(), sig);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.reset(); }, sig);
    addEventListener('pagehide', () => this.reset(), sig);
    canvasHost.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') { this.mouse.down = e.button === 0; this.mouse.active = true; this.usingTouch = false; this.usingPad = false; this.mouse.x = e.clientX; this.mouse.y = e.clientY; }
      else { this.usingTouch = true; this.stickDown(e); } // touch layer hidden for a frame: still start the stick
    }, opt);
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.active = true; } }, sig);
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse') this.mouse.down = false; }, sig);
    canvasHost.addEventListener('contextmenu', e => e.preventDefault(), sig);
    touchLayer.addEventListener('contextmenu', e => e.preventDefault(), sig);
    // belt and braces with touch-action:none: no scrolling, pinch zoom, double-tap zoom or long-press menus
    for (const el of [touchLayer, canvasHost]) {
      el.addEventListener('touchstart', e => { if (!(e.target as HTMLElement).closest('.tbtn, .hbtn')) e.preventDefault(); }, opt);
      el.addEventListener('touchmove', e => e.preventDefault(), opt);
    }

    touchLayer.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') this.stickDown(e); }, opt);
    // moves/ups are watched on window too, so nothing is missed if capture fails
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || !this.touch.slotOf(e.pointerId)) return;
      const evs = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
      const last = evs.length ? evs[evs.length - 1] : e;
      this.touch.moveTo(e.pointerId, last.clientX, last.clientY, e.timeStamp || performance.now());
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      this.endButton(e.pointerId);
      if (!this.touch.slotOf(e.pointerId)) return;
      this.stats.ups++;
      this.touch.up(e.pointerId, e.clientX, e.clientY, e.timeStamp || performance.now());
    };
    const cancel = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      this.endButton(e.pointerId);
      if (!this.touch.slotOf(e.pointerId)) return;
      this.stats.cancels++; this.touch.cancel(e.pointerId);
    };
    addEventListener('pointermove', move, { signal: this.ac.signal, capture: true });
    addEventListener('pointerup', up, { signal: this.ac.signal, capture: true });
    addEventListener('pointercancel', cancel, { signal: this.ac.signal, capture: true });
    touchLayer.addEventListener('lostpointercapture', e => { if (this.touch.slotOf(e.pointerId)) { this.stats.lost++; this.touch.cancel(e.pointerId); } }, sig);

    this.hold('t-use', () => { this.touchUse = true; this.latch.use = true; this.useTap(); }, () => { this.touchUse = false; });
    // AM: the buy / use prompt itself is a button (tap = USE, hold = hold USE, e.g. boarding a window)
    this.hold('h-prompt', () => { this.touchUse = true; this.latch.use = true; this.useTap(); }, () => { this.touchUse = false; });
    this.hold('t-reload', () => { this.latch.reload = true; this.flag(this.dtR, 'autoReload', 'Auto-reload'); });
    this.hold('t-swap', () => { this.latch.swap = true; this.flag(this.dtSwap, 'autoSwitch', 'Auto-switch on empty'); });
    this.hold('t-nade', () => { this.latch.nade = true; });
    this.hold('t-clay', () => { this.latch.clay = true; });
    this.hold('t-sprint', () => { this.sprintOn = !this.sprintOn; this.syncSprintBtn(); });
    this.hold('t-auto', () => { /* wired in main / GameScene via click too */ });
  }

  private stickDown(e: PointerEvent) {
    if ((e.target as HTMLElement).closest('.tbtn, .hbtn, button, select, input')) return;
    e.preventDefault();
    this.usingTouch = true;
    if (!this.enabled) return;
    this.stats.downs++;
    this.touch.width = innerWidth; this.touch.height = innerHeight;
    const z = currentZones(); this.touch.zones = z === DEFAULT_ZONES ? null : z;
    this.touch.down(e.pointerId, e.clientX, e.clientY, e.timeStamp || performance.now());
    try { this.touchLayer.setPointerCapture(e.pointerId); } catch { /* window listeners still see it */ }
  }
  private endButton(id: number) { const f = this.btnPointers.get(id); if (f) { this.btnPointers.delete(id); f(); } }

  /** Remove every listener (called when the game scene shuts down). */
  destroy() { this.reset(); this.ac.abort(); }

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
    const sig = { signal: this.ac.signal };
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      if (!this.enabled) return;
      this.endButton(e.pointerId);
      try { el.setPointerCapture(e.pointerId); } catch { /* fine */ }
      el.classList.add('down'); down();
      this.btnPointers.set(e.pointerId, () => { el.classList.remove('down'); up && up(); });
    }, { signal: this.ac.signal, passive: false });
    el.addEventListener('lostpointercapture', e => this.endButton(e.pointerId), sig);
  }

  reset() {
    this.stats.resets++;
    this.keys.clear(); this.mouse.down = false; this.touch.reset();
    for (const id of [...this.btnPointers.keys()]) this.endButton(id);
    this.latch = { reload: false, swap: false, use: false, nade: false, clay: false, knife: false };
    this.touchUse = false; this.autoR = AUTO_R_STILL; this.knifeAim = null;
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
    const R = STICK_R;
    const mv = this.touch.vec('move');
    if (mv.x || mv.y) { [mx, my] = shapeStick(mv.x, mv.y); }
    const a = this.touch.aim, av = this.touch.vec('aim');
    let stickAiming = false;
    if (av.x || av.y) { aim = Math.atan2(av.y, av.x); aimed = true; assisted = true; stickAiming = true; if (!this.autoShoot) fire = av.len > R * 0.45; }
    const kn = this.touch.takeKnife();
    if (kn != null) { this.latch.knife = true; this.knifeAim = kn; this.stats.knives++; }
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let padAiming = false;
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      const dz = (v: number) => (Math.abs(v) < 0.18 ? 0 : v);
      const lx = dz(gp.axes[0] || 0), ly = dz(gp.axes[1] || 0), rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
      const btn = (i: number) => !!gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4);
      const pressed = (i: number) => btn(i) && !this.padPrev[i];
      if (lx || ly || rx || ry || gp.buttons.some(b => b.pressed)) { this.usingPad = true; }
      if (lx || ly) { [mx, my] = shapeStick(lx, ly); }
      if (Math.hypot(rx, ry) > 0.3) { aim = Math.atan2(ry, rx); aimed = true; assisted = true; padAiming = true; }
      // standard mapping (Dec 3, Artur): RT fire, A use (hold to rebuild), X reload, Y switch weapon, RB grenade,
      // LB or D-pad down EXP, B or right-stick click knife, left-stick click sprint, Start/Back pause
      if (btn(7)) fire = true;
      if (btn(0)) use = true;
      if (pressed(0)) { this.latch.use = true; this.useTap(); }
      if (pressed(2)) { this.latch.reload = true; this.flag(this.dtR, 'autoReload', 'Auto-reload'); }
      if (pressed(3)) { this.latch.swap = true; this.flag(this.dtSwap, 'autoSwitch', 'Auto-switch on empty'); }
      if (pressed(5)) this.latch.nade = true;
      if (pressed(4) || pressed(13)) this.latch.clay = true;
      if (pressed(1) || pressed(11)) this.latch.knife = true;
      if (pressed(11)) this.dbl(this.dtStick); // double-click the right stick: AUTO on/off
      if (pressed(10)) this.sprintOn = !this.sprintOn; // left stick click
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
    // AL: the auto flags
    this.idleT = fire ? 0 : this.idleT + 1 / 30;
    if (this.autoUse && !use && this.autoUsable()) use = true;
    if (this.autoReload && !this.latch.reload) { const nr = this.needsReload(); if (nr === 'empty' || (nr === 'partial' && this.idleT > 1.2)) this.latch.reload = true; }
    if (this.autoSwitch && !this.latch.swap && this.canSwitch()) this.latch.swap = true;
    const cmd = makeCmd(mx, my, aim, fire && !armed && !this.latch.knife, use || this.latch.use, this.latch.reload, this.latch.swap, this.latch.nade, cookAim, power, this.latch.clay, this.latch.knife, this.sprintOn);
    this.latch = { reload: false, swap: false, use: false, nade: false, clay: false, knife: false };
    this.knifeAim = null;
    return cmd;
  }
}
