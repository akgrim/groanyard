/* The Phaser scene: draws the simulation and feeds it input. It never changes game rules itself.
   Fixed-tick loop: the sim steps at 30 Hz; drawing interpolates between ticks for smooth motion. */
import Phaser from 'phaser';
import { CELL as C, DT, Sim, Level, Zombie, Player, SimEvent, WEAPONS, PERKS, POWERS, aimAssist, hashWorld, upgradedDef, losFromPolys } from '../sim';
import { art, spriteScale } from './assets';
import { Input } from './input';
import { Lighting, Light } from './lighting';
import * as AU from './audio';
import { Hud } from './hud';

interface Part { x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number; f: number; drag: number }
interface Flash { x: number; y: number; f: number; r: number; power: number; life: number; max: number }
export interface GameInit { level: Level; floors: HTMLCanvasElement[]; seed: number; mapId: string; settings: { quality: 'high' | 'low'; assist: boolean; autoShoot: boolean } }

export class GameScene extends Phaser.Scene {
  sim!: Sim; level!: Level; input2!: Input; hud!: Hud; init0!: GameInit;
  acc = 0; alpha = 0; prev = new Map<number, { x: number; y: number }>();
  floorImgs: Phaser.GameObjects.Image[] = [];
  stationObjs: { obj: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; f: number; id: number; kind: string }[] = [];
  doorObjs: { imgs: Phaser.GameObjects.Image[]; f: number; id: number }[] = [];
  zSprites = new Map<number, Phaser.GameObjects.Sprite>();
  pSprites: Phaser.GameObjects.Sprite[] = [];
  dropSprites = new Map<number, Phaser.GameObjects.Image>();
  dyn!: Phaser.GameObjects.Graphics; fxg!: Phaser.GameObjects.Graphics; decals!: Phaser.GameObjects.Graphics;
  parts: Part[] = []; flashes: Flash[] = []; splats: { x: number; y: number; f: number; r: number; c: number }[] = [];
  lighting = new Lighting(); lightImg!: Phaser.GameObjects.Image; lightKey = 'lightmap';
  camX = 0; camY = 0; shake = 0; paused = false; over = false; viewFloor = 0;
  debug = /[?&]debug/.test(location.search); lastHash = ''; fps = 0;
  onGameOver: (w: { round: number; score: number; kills: number }) => void = () => {};
  onPause: () => void = () => {};

  constructor() { super('game'); }
  init(d: GameInit) { this.init0 = d; }

  create() {
    const d = this.init0;
    this.level = d.level; this.sim = Sim.create(d.level, d.seed, 1);
    this.lighting.scale = d.settings.quality === 'high' ? 0.5 : 0.33;
    this.prev.clear(); this.zSprites.clear(); this.dropSprites.clear(); this.parts = []; this.flashes = []; this.splats = []; this.acc = 0; this.over = false; this.paused = false;
    // floors
    this.floorImgs = d.floors.map((cv, i) => {
      const key = 'floor' + i + '_' + d.seed; if (this.textures.exists(key)) this.textures.remove(key);
      this.textures.addCanvas(key, cv);
      const F = this.level.floors[i];
      return this.add.image(0, 0, key).setOrigin(0, 0).setDisplaySize(F.cols * C, F.rows * C).setDepth(0);
    });
    this.decals = this.add.graphics().setDepth(1);
    // doors and stations
    this.doorObjs = this.level.doors.map(dr => ({ id: dr.id, f: dr.f, imgs: dr.cells.map(([x, y]) => this.add.image((x + 0.5) * C, (y + 0.5) * C, 'door_closed').setDisplaySize(C, C).setDepth(2)) }));
    this.stationObjs = this.level.stations.map(s => {
      const obj = this.add.image(s.x, s.y, 'station_' + s.kind).setDepth(2).setDisplaySize(26, 26);
      const label = this.add.text(s.x, s.y - 22 - (s.cx % 2) * 12, this.stationLabel(s.id), { fontFamily: 'system-ui, sans-serif', fontSize: '10px', color: '#f4f0e0', backgroundColor: 'rgba(0,0,0,0.45)', padding: { x: 3, y: 1 } }).setOrigin(0.5, 1).setDepth(6).setResolution(2);
      return { obj, label, f: s.f, id: s.id, kind: s.kind };
    });
    this.dyn = this.add.graphics().setDepth(3);
    this.fxg = this.add.graphics().setDepth(5);
    this.pSprites = this.sim.world.players.map(() => this.add.sprite(0, 0, 'player').setDepth(4.5));
    // lighting overlay (screen space)
    this.makeLightTexture();
    // input + hud
    this.input2 = new Input(document.getElementById('game')!, document.getElementById('touch')!);
    this.hud = new Hud();
    this.input2.autoShoot = d.settings.autoShoot;
    this.hud.show(this.input2.usingTouch);
    document.getElementById('h-autoshoot')!.classList.toggle('hidden', !this.input2.usingTouch);
    document.getElementById('h-autoshoot')!.classList.toggle('on', this.input2.autoShoot);
    const p = this.sim.world.players[0]; this.camX = p.x; this.camY = p.y;
    this.scale.on('resize', this.onResize, this); this.onResize();
    this.events.once('shutdown', () => { this.scale.off('resize', this.onResize, this); this.hud.hide(); });
    (window as any).__gy = { scene: this, sim: () => this.sim, hash: () => hashWorld(this.sim.world) };
  }

  makeLightTexture() {
    const w = this.scale.width, h = this.scale.height;
    this.lighting.resize(w, h);
    if (this.textures.exists(this.lightKey)) this.textures.remove(this.lightKey);
    this.textures.addCanvas(this.lightKey, this.lighting.canvas);
    if (this.lightImg) this.lightImg.setTexture(this.lightKey);
    else this.lightImg = this.add.image(0, 0, this.lightKey).setOrigin(0, 0).setScrollFactor(0).setDepth(8);
    this.fitLight();
  }
  /** Screen-fixed objects still scale with camera zoom around the screen centre, so size the overlay to cancel that. */
  fitLight() {
    const w = this.scale.width, h = this.scale.height, z = this.cameras.main.zoom;
    this.lightImg.setPosition(w / 2 - w / (2 * z), h / 2 - h / (2 * z)).setDisplaySize(w / z, h / z);
  }
  onResize() {
    const w = this.scale.width, h = this.scale.height;
    // show about 15 cells on the short side of a phone, more on a big screen
    this.cameras.main.setZoom(Math.max(0.55, Math.min(2.2, Math.min(w, h) / (Math.min(w, h) < 600 ? 560 : 760))));
    this.makeLightTexture(); this.fitLight();
  }

  stationLabel(id: number): string {
    const s = this.level.stations[id];
    if (s.kind === 'gun') return (this.sim.level.guns[s.ref] || WEAPONS[s.ref]).name + ' · ' + s.cost;
    if (s.kind === 'perk') return PERKS[s.ref].name + ' · ' + s.cost;
    if (s.kind === 'power') return 'Power' + (s.cost ? ' · ' + s.cost : '');
    if (s.kind === 'bench') return 'Pack-a-Lunch · ' + s.cost;
    return 'Mystery Box · ' + (this.sim.level.box?.cost || 950);
  }

  // ---------- loop ----------
  update(_t: number, deltaMs: number) {
    this.fps = this.fps * 0.95 + (1000 / Math.max(1, deltaMs)) * 0.05;
    if (this.input2.pauseRequested) { this.input2.pauseRequested = false; if (!this.over) this.setPaused(!this.paused); }
    if (!this.paused && !this.over) {
      this.acc += Math.min(deltaMs, 250) / 1000;
      let n = 0;
      while (this.acc >= DT && n < 8) {
        this.snapshot();
        const p0 = this.sim.world.players[0]; this.input2.tickAutoR(!!p0.moving, DT);
        const los = losFromPolys(this.sim.level.collision[p0.f]?.bullet || [], this.sim.world.doorsOpen);
        const cmd = this.input2.sample(this.playerScreen(), this.init0.settings.assist ? (a: number) => aimAssist(this.sim.world, 0, a) : undefined, this.sim.world, 0, los);
        this.sim.step([cmd]);
        this.handleEvents(this.sim.world.events);
        this.acc -= DT; n++;
      }
      if (n === 8) this.acc = 0;
    }
    this.alpha = this.acc / DT;
    this.draw(deltaMs / 1000);
  }
  setPaused(v: boolean) { this.paused = v; this.input2.reset(); if (v) this.onPause(); }

  snapshot() {
    const w = this.sim.world;
    for (const z of w.zombies) this.prev.set(z.id, { x: z.x, y: z.y });
    for (const p of w.players) this.prev.set(-1 - p.id, { x: p.x, y: p.y });
  }
  lerpPos(id: number, x: number, y: number) { const q = this.prev.get(id); if (!q) return { x, y }; return { x: q.x + (x - q.x) * this.alpha, y: q.y + (y - q.y) * this.alpha }; }
  playerScreen() {
    const cam = this.cameras.main, p = this.sim.world.players[0];
    return { x: (p.x - cam.worldView.x) * cam.zoom, y: (p.y - cam.worldView.y) * cam.zoom };
  }

  // ---------- events -> sound, particles, lights ----------
  handleEvents(evs: SimEvent[]) {
    for (const e of evs) {
      const f = e.f ?? this.viewFloor;
      switch (e.type) {
        case 'shot': AU.play('shot', e.s); this.flashes.push({ x: e.x!, y: e.y!, f, r: 190, power: 0.95, life: 0.07, max: 0.07 }); break;
        case 'hit': AU.play('hit'); this.burst(e.x!, e.y!, f, 3, 0xfff2c0, 110, 2); break;
        case 'kill': AU.play('kill'); this.burst(e.x!, e.y!, f, e.s === 'brute' ? 12 : 7, e.s === 'skitter' ? 0xb070e0 : 0x7ee04a, 140, 3.5); this.splats.push({ x: e.x!, y: e.y!, f, r: e.s === 'brute' ? 20 : 12, c: e.s === 'skitter' ? 0x5a2c7a : 0x3f6f22 }); if (this.splats.length > 90) this.splats.shift(); break;
        case 'tear': AU.play('tear'); this.burst(e.x!, e.y!, f, 4, 0xb8864e, 90, 3); break;
        case 'board': AU.play('board'); break;
        case 'impact': this.burst(e.x!, e.y!, f, 2, 0xcfd6dc, 80, 2); break;
        case 'boom': AU.play('boom'); this.burst(e.x!, e.y!, f, 18, 0xff9a5c, 220, 4); this.flashes.push({ x: e.x!, y: e.y!, f, r: 300, power: 1, life: 0.3, max: 0.3 }); this.shake = Math.max(this.shake, 6); break;
        case 'bigboom': this.cameras.main.flash(250, 255, 240, 200); break;
        case 'hurt': AU.play('hurt'); this.shake = Math.max(this.shake, 5); this.cameras.main.flash(120, 120, 0, 0); break;
        case 'banner': { const [t, s, c] = (e.s || '').split('|'); this.hud.banner(t, s, c); break; }
        case 'round': AU.play('round'); break;
        case 'roundEnd': AU.play('roundEnd'); break;
        case 'power': AU.play('power'); break;
        case 'buy': case 'perk': AU.play('buy'); break;
        case 'deny': AU.play('deny'); break;
        case 'power-up': AU.play('pickup'); break;
        case 'reload': AU.play('reload'); break;
        case 'groan': AU.play('groan'); break;
        case 'gameover': this.over = true; { const p = this.sim.world.players[0]; this.time.delayedCall(600, () => this.onGameOver({ round: this.sim.world.round, score: p.score, kills: p.kills })); } break;
      }
    }
  }
  burst(x: number, y: number, f: number, n: number, color: number, speed: number, size: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.3, max: 0.6, color, size: size * (0.6 + Math.random() * 0.6), f, drag: 0.9 });
    }
    if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
  }

  // ---------- drawing ----------
  draw(dt: number) {
    const w = this.sim.world, lv = this.level, p = w.players[0], pf = p.f;
    this.viewFloor = pf;
    this.floorImgs.forEach((im, i) => im.setVisible(i === pf));
    // camera: follow with a little look-ahead toward the aim
    const pp = this.lerpPos(-1, p.x, p.y), cam = this.cameras.main;
    const look = 70 / cam.zoom, tx = pp.x + Math.cos(p.ang) * look, ty = pp.y + Math.sin(p.ang) * look;
    this.camX += (tx - this.camX) * Math.min(1, dt * 8); this.camY += (ty - this.camY) * Math.min(1, dt * 8);
    let sx = 0, sy = 0; if (this.shake > 0) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; this.shake = Math.max(0, this.shake - dt * 30); }
    cam.centerOn(this.camX + sx, this.camY + sy);
    // doors, stations
    for (const d of this.doorObjs) { const vis = d.f === pf && !w.doorsOpen[d.id]; for (const im of d.imgs) im.setVisible(vis); }
    for (const s of this.stationObjs) {
      let vis = s.f === pf;
      if (s.kind === 'crate' && s.id !== w.crate.station) { s.obj.setVisible(vis).setAlpha(0.25); s.label.setVisible(false); continue; }
      s.obj.setVisible(vis); s.label.setVisible(vis);
      const st = lv.stations[s.id];
      if (st.power && !w.power) s.obj.setAlpha(0.55); else s.obj.setAlpha(1);
      if (s.kind === 'crate' && w.crate.state !== 'idle') s.label.setText(w.crate.state === 'spin' ? '? ? ?' : (w.crate.weapon === 'teddy' ? 'The box is moving!' : (this.sim.level.guns[w.crate.weapon] || WEAPONS[w.crate.weapon] || { name: '?' }).name + ' - take it!'));
      else if (s.kind === 'crate') s.label.setText(this.stationLabel(s.id));
    }
    // boards and window state
    const g = this.dyn; g.clear();
    const c = w.crate;
    if (c.hintX && (c.state === 'flee' || c.weapon === 'teddy' || c.uses > 0) && c.hintF === pf) {
      const pulse = 0.6 + 0.4 * Math.sin(w.time * 6);
      g.fillStyle(0xffe27a, pulse).lineStyle(2, 0x3a2a10, 1);
      g.fillTriangle(c.hintX, c.hintY - 18, c.hintX - 10, c.hintY, c.hintX + 10, c.hintY);
    }

    for (const win of lv.windows) {
      if (win.f !== pf) continue;
      const b = w.boards[win.id], horiz = win.dir[1] !== 0;
      for (const [cx, cy] of win.cells) for (let i = 0; i < b; i++) {
        const o = (i - 2.5) * 6;
        g.fillStyle(0x9a7044, 1).lineStyle(1, 0x3a2a18, 1);
        if (horiz) { g.fillRect(cx * C + 2, cy * C + C / 2 + o - 2, C - 4, 4); } else { g.fillRect(cx * C + C / 2 + o - 2, cy * C + 2, 4, C - 4); }
      }
    }
    // decals
    this.decals.clear();
    for (const s of this.splats) if (s.f === pf) this.decals.fillStyle(s.c, 0.6).fillCircle(s.x, s.y, s.r);
    // drops
    const seenDrops = new Set<number>();
    for (const d of w.drops) {
      seenDrops.add(d.id);
      let im = this.dropSprites.get(d.id);
      if (!im) { im = this.add.image(d.x, d.y, 'drop_' + d.type).setDepth(4); this.dropSprites.set(d.id, im); }
      im.setVisible(d.f === pf && !(d.t < 5 && Math.floor(d.t * 6) % 2 === 0)).setPosition(d.x, d.y + Math.sin(w.time * 4 + d.id) * 3);
    }
    for (const [id, im] of this.dropSprites) if (!seenDrops.has(id)) { im.destroy(); this.dropSprites.delete(id); }
    // zombies
    const seen = new Set<number>();
    for (const z of w.zombies) {
      seen.add(z.id);
      let sp = this.zSprites.get(z.id);
      const key = 'zombie_' + z.type;
      if (!sp) { sp = this.add.sprite(z.x, z.y, key).setDepth(4); sp.setScale(spriteScale(key)); this.zSprites.set(z.id, sp); }
      const q = this.lerpPos(z.id, z.x, z.y);
      sp.setVisible(z.f === pf).setPosition(q.x, q.y).setRotation(z.ang);
      this.animate(sp, key, z.swipe > 0 ? 'attack' : z.state === 'tear' ? 'tear' : 'walk', z);
      if (z.hitT > 0) sp.setTintFill(0xffffff); else sp.clearTint();
    }
    for (const [id, sp] of this.zSprites) if (!seen.has(id)) { sp.destroy(); this.zSprites.delete(id); this.prev.delete(id); }
    // players
    w.players.forEach((pl, i) => {
      const sp = this.pSprites[i], q = this.lerpPos(-1 - pl.id, pl.x, pl.y);
      sp.setVisible(pl.f === pf && !pl.out).setPosition(q.x, q.y).setRotation(pl.ang).setScale(spriteScale('player'));
      sp.setAlpha(pl.downed ? 0.45 : pl.inv > 0 && Math.floor(w.time * 10) % 2 === 0 ? 0.5 : 1);
      this.animate(sp, 'player', pl.downed ? 'down' : pl.firedT > 0 ? 'shoot' : pl.reloadT > 0 ? 'reload' : pl.moving ? 'walk' : 'idle', null);
    });
    // bullets, muzzle flashes, particles
    const fx = this.fxg; fx.clear();
    for (const b of w.bullets) if (b.f === pf) { fx.lineStyle(b.up ? 3 : 2, b.up ? 0xc58bff : 0xffe27a, 1); fx.lineBetween(b.x, b.y, b.x - b.vx * 0.018, b.y - b.vy * 0.018); }
    for (const pl of w.players) if (pl.firedT > 0 && pl.f === pf) { const mx = pl.x + Math.cos(pl.ang) * 24, my = pl.y + Math.sin(pl.ang) * 24; fx.fillStyle(0xfff0b0, 0.9).fillCircle(mx, my, 7); fx.fillStyle(0xffffff, 1).fillCircle(mx, my, 3); }
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const q = this.parts[i]; q.life -= dt; if (q.life <= 0) { this.parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.pow(q.drag, dt * 30); q.vy *= Math.pow(q.drag, dt * 30);
      if (q.f === pf) fx.fillStyle(q.color, Math.min(1, q.life / q.max + 0.2)).fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    // aim line for touch players (helps without a cursor)
    if (this.input2.usingTouch && this.input2.sticks.aim) { fx.lineStyle(1, 0xffffff, 0.25); fx.lineBetween(pp.x, pp.y, pp.x + Math.cos(p.ang) * 160, pp.y + Math.sin(p.ang) * 160); }
    if (this.input2.autoShoot && p.f === pf && !p.out) {
      fx.lineStyle(2, 0x9fd0e8, 0.32); fx.strokeCircle(pp.x, pp.y, this.input2.autoR);
      fx.lineStyle(1, 0x9fd0e8, 0.12); fx.strokeCircle(pp.x, pp.y, this.input2.autoR - 4);
    }
    this.drawLights(dt);
    this.hud.update(this.sim, this.sim.prompt(p), this.input2);
    this.updateTouchSticks();
    if (this.debug) this.drawDebug();
  }

  animate(sp: Phaser.GameObjects.Sprite, key: string, action: string, z: Zombie | null) {
    const name = key + ':' + action;
    if (art.anims.has(name)) { if (sp.anims.currentAnim?.key !== name) sp.play(name); return; }
    if (art.anims.has(key + ':walk') && action !== 'walk') { if (sp.anims.currentAnim?.key !== key + ':walk') sp.play(key + ':walk'); return; }
    // placeholder: a little waddle so movement still reads
    if (z) { const s = spriteScale(key), wob = Math.sin(this.sim.world.time * z.speed / 10 + z.id) * 0.06; sp.setScale(s * (1 + wob), s * (1 - wob)); }
  }

  drawLights(dt: number) {
    const w = this.sim.world, p = w.players[0], pf = p.f, cam = this.cameras.main;
    const blocks = (cx: number, cy: number) => this.sim.lightBlock(pf, cx, cy);
    const pp = this.lerpPos(-1, p.x, p.y);
    const lights: Light[] = [
      { x: pp.x, y: pp.y, r: w.power ? 330 : 230, power: 0.95, rays: this.lighting.scale >= 0.5 ? 180 : 100 },
      { x: pp.x, y: pp.y, r: 640, a0: p.ang - 0.46, a1: p.ang + 0.46, power: p.downed ? 0.3 : 1, rays: 70 }
    ];
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i]; fl.life -= dt; if (fl.life <= 0) { this.flashes.splice(i, 1); continue; }
      if (fl.f === pf && lights.length < 10) lights.push({ x: fl.x, y: fl.y, r: fl.r, power: fl.power * (fl.life / fl.max), rays: 48 });
    }
    const darkness = w.special ? 0.9 : w.power ? 0.8 : 0.9, tint = w.special ? '30,8,40' : '4,7,12';
    this.lighting.draw({ x: cam.worldView.x, y: cam.worldView.y, zoom: cam.zoom, w: this.scale.width, h: this.scale.height }, darkness, tint, lights, blocks, C);
    (this.textures.get(this.lightKey) as Phaser.Textures.CanvasTexture).refresh();
  }

  updateTouchSticks() {
    const show = this.input2.usingTouch && !this.paused && !this.over;
    document.getElementById('touch')!.classList.toggle('hidden', !show);
    if (show) this.input2.layoutBases();
    for (const s of ['move', 'aim'] as const) {
      const el = document.getElementById('stick-' + s)!, st = this.input2.sticks[s];
      if (!st || !show) { el.classList.add('hidden'); continue; }
      el.classList.remove('hidden'); el.style.left = st.ox + 'px'; el.style.top = st.oy + 'px';
      const dx = st.x - st.ox, dy = st.y - st.oy, l = Math.hypot(dx, dy), m = Math.min(l, 56), k = l > 0 ? m / l : 0;
      (el.firstElementChild as HTMLElement).style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      if (s === 'aim') el.classList.toggle('firing', this.input2.autoShoot ? l > 10 : l > 56 * 0.45);
    }
  }

  drawDebug() {
    const w = this.sim.world;
    if (w.tick % 30 === 0) this.lastHash = hashWorld(w);
    const d = w.dir;
    this.hud.debug(`fps ${this.fps.toFixed(0)}  tick ${w.tick}  hash ${this.lastHash}\nround ${w.round} ${w.roundState}  alive ${w.zombies.length}  spawned ${w.spawned}/${w.toSpawn}\ndirector ${d.phase}  pressure ${d.pressure.toFixed(1)} / ${d.budget.toFixed(1)}\nflankers ${w.zombies.filter(z => z.flank).length}  floor ${w.players[0].f}`);
  }
}

export function weaponName(p: Player, guns?: Record<string, { name: string } & any>): string {
  const cat = guns || WEAPONS, ws = p.weapons[p.cur], d = cat[ws.id] || WEAPONS[ws.id];
  return ws.up ? upgradedDef(d).name : d.name;
}
export { POWERS };
