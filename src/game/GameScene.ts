/* The Phaser scene: draws the simulation and feeds it input. It never changes game rules itself.
   Fixed-tick loop: the sim steps at 30 Hz; drawing interpolates between ticks for smooth motion. */
import { hideLoading } from './loading';
import { restoreSim } from '../sim/saveState';
import { pickCrew, CREW_COLORS, CREW_CSS } from './portrait';
import Phaser from 'phaser';
import { CELL as C, DT, Sim, Level, Zombie, Player, World, SimEvent, WEAPONS, PERKS, POWERS, POWER_IDS, aimAssist, hashWorld, upgradedDef, losFromPolys, trapCells, trapCenter, TELE_RADIUS, NADE, KENO_ROOMS, newPlayer } from '../sim';
import { art, spriteScale } from './assets';
import { Input } from './input';
import { Lighting, Light, lightAt, silhouetteTint } from './lighting';
import * as AU from './audio';
import { Hud } from './hud';
import { installPowerIcons } from './powerIcons';
import { roomSlotId } from './soundSlots';
import { PROP_ART_KINDS, propArtKey, renderPropArt } from './propArt';
/** chunk switch: true = every furniture kind uses the drawn-in-code art */
const PROC_PROPS = true;
const PROP_ART_META = new Map<string, { ox: number; oy: number; fw: number; fh: number }>();
import { isTalking } from './voiceUI';
import { ensureHoldTextures, hasGunTex, gunTexKey, holdKeyFor, heldPose, gunClass, heldPlace, ensureSheetTexture, ensurePlaqueTexture } from './gunArt';
import { bloodPlan, decalCap } from './blood';
import { PROP_DEFS, MapProp, propSize, propCoverOf, faceOf, propArtRot , propDims } from '../sim/props';
import * as Egg from '../sim/egg';
import { registerPlayerSheet, PLAYER_ANIMS } from './playerArt';
import type { NetHost, NetClient } from '../net/session';
import { writeWorld } from '../net/snapshot';
import type { Seat } from '../net/session';
import { remotePos } from '../net/session';
import { EMPTY_CMD } from '../sim/types';
import { lobbyNet } from './online';
import { CHIMP } from '../sim/nades';
import { CRATE_W, CRATE_H } from '../sim/level';
import { lobbySpot, MENU_CHAIR, MENU_ROOM, MENU_LAMP, ARM_NEED, MenuState, newMenuState, menuTick, menuUsable } from '../sim/menuRoom';

interface Part { x: number; y: number; vx: number; vy: number; life: number; max: number; color: number; size: number; f: number; drag: number; shape?: 'puff' | 'star' | 'chip'; grow?: number; rise?: number }
interface Ring { x: number; y: number; f: number; r0: number; r1: number; life: number; max: number; color: number; w: number }
interface Flash { x: number; y: number; f: number; r: number; power: number; life: number; max: number }
export type ZoomMode = 'in' | 'normal' | 'out';
/** Online play: the host runs the real sim; clients mirror it (see src/net). */
export interface NetInit { role: 'host' | 'client'; host?: NetHost; client?: NetClient; n: number; me: number; names: string[]; code: string; crews?: number[] }
export interface GameInit { /** the title-screen interrogation room: no zombies, no HUD */ menu?: boolean; /** solo character (random when missing) */ crew?: number; /** Save and Quit: continue this world */ resume?: World; net?: NetInit; level: Level; floors: HTMLCanvasElement[]; seed: number; mapId: string; settings: { quality: 'high' | 'low'; assist: boolean; autoShoot: boolean; gore?: boolean; zoom?: ZoomMode } }

export class GameScene extends Phaser.Scene {
  sim!: Sim; level!: Level; input2!: Input; hud!: Hud; init0!: GameInit;
  acc = 0; alpha = 0; prev = new Map<number, { x: number; y: number }>();
  floorImgs: Phaser.GameObjects.Image[] = [];
  turretShots: Record<number, { x: number; y: number; t: number }> = {};
  wallPlaques: { g: Phaser.GameObjects.Graphics; f: number }[] = [];
  stationObjs: { obj: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; f: number; id: number; kind: string }[] = [];
  doorObjs: { imgs: Phaser.GameObjects.Image[]; f: number; id: number }[] = [];
  zSprites = new Map<number, Phaser.GameObjects.Sprite>();
  pSprites: Phaser.GameObjects.Sprite[] = [];
  heldGuns: Phaser.GameObjects.Image[] = [];
  bulletOrigin = new Map<number, { ox: number; oy: number; dx: number; dy: number }>();
  /** Muzzle position relative to the player's centre, for the muzzle flash and tracers (any gun, any aim, remote players too). */
  muzzleOf(pl: Player, id: string, def: any, cls: ReturnType<typeof gunClass>): { x: number; y: number } {
    if (hasGunTex(this, id)) { const p = heldPose(pl.ang, cls, pl.firedT, pl.reloadT); return { x: p.bx, y: p.by }; }
    const hp = heldPlace(id, cls, pl.ang, pl.firedT, pl.reloadT); return { x: hp.bx, y: hp.by };
  }
  dropSprites = new Map<number, Phaser.GameObjects.Image>();
  dyn!: Phaser.GameObjects.Graphics; fxg!: Phaser.GameObjects.Graphics; decals!: Phaser.GameObjects.Graphics;
  parts: Part[] = []; rings: Ring[] = []; crateT = 0; flashes: Flash[] = []; splats: { x: number; y: number; f: number; r: number; c: number; life?: number; max?: number }[] = [];
  propImgs: { im: Phaser.GameObjects.Image; f: number }[] = [];
  eggImgs: { im: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; id: number; f: number }[] = [];
  feelImgs: { im: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; id: number; f: number }[] = [];
  gore = true;
  lastLights: Light[] = [];
  lighting = new Lighting(); lightImg!: Phaser.GameObjects.Image; lightKey = 'lightmap';
  camX = 0; camY = 0; shake = 0; paused = false; over = false; viewFloor = 0;
  zoomMode: ZoomMode = 'in';
  debug = /[?&]debug/.test(location.search); lastHash = ''; fps = 0;
  /** Double-tap AUTO toggle (main flips the saved setting and every AUTO button). */
  onToggleAuto: () => void = () => {};
  onGameOver: (w: { round: number; score: number; kills: number }) => void = () => {};
  onPause: () => void = () => {};
  uig!: Phaser.GameObjects.Graphics; reloadTxt!: Phaser.GameObjects.Text; reloadMax = 0; lastReloadT = 0;
  /** Off-screen zombie arrows drawn last frame (for tests). */
  arrows: { x: number; y: number; a: number; alpha: number }[] = [];
  powerArrows: { x: number; y: number; type: string }[] = [];
  dropArrowImgs = new Map<number, Phaser.GameObjects.Image>();
  me = 0; net: NetInit | null = null; nameTags: Phaser.GameObjects.Text[] = [];
  mateTags: Phaser.GameObjects.Text[] = []; mateArrows: { x: number; y: number; crew: number; name: string }[] = [];
  menu = false; menuS: MenuState = newMenuState(); menuTxt: Phaser.GameObjects.Text | null = null; menuNote = ''; menuNoteT = 0; strainT = 0;
  /** The player the camera follows: you, or a teammate while you are out. */
  get viewP(): Player { const w = this.sim.world, p = w.players[this.me]; if (!p.out) return p; return w.players.find(o => !o.out) || p; }

  constructor() { super('game'); }
  init(d: GameInit) { this.init0 = d; }

  create() {
    const d = this.init0;
    // Phaser reuses this scene object between games: forget every game object from the last run
    // (they were destroyed at shutdown; touching one throws and leaves a half-built, HUD-less scene).
    (this as any).lightImg = undefined; this.stationObjs = []; this.wallPlaques = []; this.doorObjs = []; this.propImgs = []; this.eggImgs = []; this.feelImgs = []; this.pSprites = []; this.heldGuns = []; this.nameTags = []; this.mateTags = []; this.mateArrows = []; this.arrows = []; this.powerArrows = []; this.dropArrowImgs = new Map();
    this.level = d.level; this.net = d.net || null; this.me = this.net ? this.net.me : 0;
    this.menu = !!d.menu; this.menuS = newMenuState(); this.menuTxt = null;
    this.sim = d.resume ? restoreSim(d.level, d.resume) : Sim.create(d.level, d.seed, this.net ? this.net.n : 1);
    // title-room lockers: the Wunderwaffle joins the box for this one game (the host rolls the box online)
    if (!d.menu && !d.resume && (!this.net || this.net.role === 'host')) {
      try { if (localStorage.getItem('gy_waffe') === '1') { this.sim.world.waffe = true; localStorage.removeItem('gy_waffe'); } } catch { /* private mode */ }
    }
    if (this.net) this.net.names.forEach((nm, i) => { const pl = this.sim.world.players[i]; if (pl) pl.name = nm; });
    // characters: online the host hands out distinct ones; solo picks one at random
    this.sim.world.players.forEach((pl, i) => { pl.crew = this.net?.crews?.[i] ?? pl.crew ?? (i === 0 && d.crew != null ? d.crew : i === 0 ? pickCrew([]) : i % 4); });
    this.lighting.scale = d.settings.quality === 'high' ? 0.5 : 0.33;
    this.gore = d.settings.gore !== false;
    this.zoomMode = d.settings.zoom || 'in';
    this.prev.clear(); this.zSprites.clear(); this.dropSprites.clear(); this.parts = []; this.rings = []; this.flashes = []; this.splats = []; this.acc = 0; this.over = false; this.paused = false;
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
      const sz = s.kind === 'gun' || s.kind === 'howie' || s.kind === 'perk' || s.kind === 'bench' || s.kind === 'crate' ? 40 : 34;
      const perkTex: Record<string, string> = { ironhide: 'perk_jugg', quickhands: 'perk_speedy', rapidpulse: 'perk_tapioca', secondwind: 'perk_revive' };
      const tex = s.kind === 'perk' && perkTex[s.ref] && this.textures.exists(perkTex[s.ref]) ? perkTex[s.ref] : 'station_' + s.kind;
      const obj = this.add.image(s.x, s.y, tex).setDepth(2).setDisplaySize((s.kind === 'bench' ? 52 : s.kind === 'crate' ? CRATE_W + 4 : sz) * (s.sw || 1), (s.kind === 'bench' ? 52 : s.kind === 'crate' ? CRATE_H + 4 : sz) * (s.sh || 1)); // AC: the box is a long 1x2 crate; AS: sized
      if ((s.ang != null || s.turn) && !(s.kind === 'gun' && s.wall)) obj.setRotation(s.ang ?? (s.turn || 0) * Math.PI / 4);
      if (s.kind === 'gun' && s.wall) {
        // mounted on the wall face: a chalk-outlined plaque along the wall, gun lying flat along it
        const along = s.wall === 'e' || s.wall === 'w';
        obj.setRotation(along ? Math.PI / 2 : 0);
        const pw = along ? 16 : 46, ph = along ? 46 : 16;
        const ox = s.wall === 'w' ? -4 : s.wall === 'e' ? 4 : 0, oy = s.wall === 'n' ? -4 : s.wall === 's' ? 4 : 0;
        const plq = this.add.graphics().setDepth(1.9);
        plq.fillStyle(0x2a2622, 0.95).fillRoundedRect(s.x + ox - pw / 2, s.y + oy - ph / 2, pw, ph, 3);
        plq.lineStyle(1.5, 0xe8e2cc, 0.8).strokeRoundedRect(s.x + ox - pw / 2 + 2, s.y + oy - ph / 2 + 2, pw - 4, ph - 4, 2);
        plq.fillStyle(0x8a7a5a, 1);
        for (const k of [-1, 1]) plq.fillCircle(s.x + ox + (along ? 0 : k * (pw / 2 - 4)), s.y + oy + (along ? k * (ph / 2 - 4) : 0), 1.6);
        this.wallPlaques.push({ g: plq, f: s.f });
      }
      const label = this.add.text(s.x, s.y - 22 - (s.cx % 2) * 12, this.stationLabel(s.id), { fontFamily: 'system-ui, sans-serif', fontSize: '10px', color: '#f4f0e0', backgroundColor: 'rgba(0,0,0,0.45)', padding: { x: 3, y: 1 } }).setOrigin(0.5, 1).setDepth(6).setResolution(2);
      if (s.kind === 'gun' && s.wall) { const dx = s.wall === 'w' ? 1 : s.wall === 'e' ? -1 : 0, dy = s.wall === 'n' ? 1 : s.wall === 's' ? -1 : 0; label.setPosition(s.x + dx * 30, s.y + dy * 30 + (dy ? 0 : -14)).setOrigin(0.5, dy > 0 ? 0 : 1); }
      return { obj, label, f: s.f, id: s.id, kind: s.kind };
    });
    if (this.net?.role === 'host' && !this.menu) this.wireDropIn();
    installPowerIcons(this, POWER_IDS); (window as any).__gyAU = AU;
    this.ensurePropTex(); ensureHoldTextures(this, this.sim.level.guns).then(() => this.applyGunArt());
    this.spawnProps();
    this.spawnEggs();
    this.spawnFeels();
    this.spawnLogicFX();
    this.dyn = this.add.graphics().setDepth(3);
    this.fxg = this.add.graphics().setDepth(5);
    this.uig = this.add.graphics().setDepth(9);
    this.reloadTxt = this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '12px', color: '#ffe9a8', stroke: '#000', strokeThickness: 3 }).setOrigin(0, 0.5).setDepth(9).setVisible(false);
    this.reloadMax = 0; this.lastReloadT = 0;
    this.pSprites = this.sim.world.players.map(() => this.add.sprite(0, 0, 'player').setDepth(4.5));
    this.heldGuns = this.sim.world.players.map(() => this.add.image(0, 0, 'station_gun').setDepth(4.6).setVisible(false).setDisplaySize(20, 20));
    this.nameTags = this.net ? this.sim.world.players.map(pl => this.add.text(0, 0, pl.name || '', { fontFamily: 'monospace', fontSize: '11px', color: '#bff5c8', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(7).setVisible(false)) : [];
    // lighting overlay (screen space)
    this.makeLightTexture();
    // input + hud
    this.input2 = new Input(document.getElementById('game')!, document.getElementById('touch')!);
    this.hud = new Hud();
    this.input2.autoShoot = d.settings.autoShoot;
    this.input2.autoUsable = () => { const me = this.sim.world.players[this.me]; if (!me || me.out || me.downed) return false; const pr = this.sim.prompt(me); return !!pr && (pr.kind === 'window' || pr.kind === 'revive'); };
    this.input2.needsReload = () => { const me = this.sim.world.players[this.me]; if (!me || me.out || me.downed || me.reloadT > 0) return null; const ws = me.weapons[me.cur]; if (!ws || ws.res <= 0 || ws.upT > 0) return null; const d = this.sim.wdef(ws); return ws.mag <= 0 ? 'empty' : ws.mag < d.mag ? 'partial' : null; };
    this.input2.canSwitch = () => { const me = this.sim.world.players[this.me]; if (!me || me.out || me.downed || me.weapons.length < 2) return false; const ws = me.weapons[me.cur]; return !!ws && ws.mag <= 0 && ws.res <= 0 && me.weapons.some((o, i) => i !== me.cur && (o.mag > 0 || o.res > 0)); };
    this.input2.onAutoFlag = (n, on) => { this.menuNote = ''; this.hud.toast?.(`${n}: ${on ? 'ON' : 'OFF'}`); };
    this.input2.repairing = () => { const me = this.sim.world.players[this.me]; if (!me || me.out || me.downed) return false; const pr = this.sim.prompt(me); return !!pr && pr.kind === 'window'; };
    this.hud.show(this.input2.usingTouch);
    document.getElementById('touch')!.classList.toggle('menu-mode', this.menu);
    document.getElementById('t-walkie')!.classList.toggle('hidden', !this.net); // push-to-talk only in online games
    if (this.menu) {
      this.hud.hide(); document.getElementById('touch')!.classList.toggle('hidden', !this.input2.usingTouch);
      this.menuTxt = this.add.text(0, 0, '', { fontFamily: 'system-ui, sans-serif', fontSize: '13px', color: '#f4ecd0', stroke: '#000', strokeThickness: 4, align: 'center' }).setOrigin(0.5, 1).setDepth(9).setResolution(2);
      const p0 = this.sim.world.players[0]; p0.x = MENU_CHAIR.x; p0.y = MENU_CHAIR.y; p0.ang = -Math.PI / 2;
    }
    document.getElementById('h-autoshoot')!.classList.toggle('hidden', !this.input2.usingTouch);
    document.getElementById('h-autoshoot')!.classList.toggle('on', this.input2.autoShoot);
    const p = this.sim.world.players[this.me]; this.camX = p.x; this.camY = p.y;
    this.scale.on('resize', this.onResize, this); this.onResize();
    if (!this.menu) hideLoading(); // the game is built: drop the loading screen after its first painted frames
    this.events.once('shutdown', () => { this.scale.off('resize', this.onResize, this); this.input2.destroy(); this.hud.hide(); AU.setPowerHum(false); AU.setAmbience(null, 0); document.getElementById('touch')!.classList.remove('menu-mode'); document.getElementById('t-use')?.classList.remove('menu-off'); });
    (window as any).__gy = { perf: () => this.perfStats(), scene: this, me: () => this.me, sim: () => this.sim, hash: () => hashWorld(this.sim.world) };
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
  viewCells() {
    // in: close-up (7 tiles on the short side); normal: the old close-up; out: the old normal view
    return this.zoomMode === 'in' ? 7 : this.zoomMode === 'out' ? 15 : 11;
  }
  /** Menu room: fit the whole room (walls included) into the screen area under the TV. */
  menuView() {
    const w = this.scale.width, h = this.scale.height, tv = document.getElementById('tv-wrap');
    const top = tv && !document.getElementById('scr-title')!.classList.contains('hidden') ? Math.min(h * 0.7, tv.getBoundingClientRect().bottom + 2) : 0;
    // fit the floor plus a sliver of wall, right under the TV (no dead band between the TV and the room on phones)
    const r = MENU_ROOM, rw = (r.x1 - r.x0 + 1.6) * C, rh = (r.y1 - r.y0 + 1.6) * C;
    const zoom = Math.max(0.3, Math.min(2.6, Math.min(w / rw, (h - top) / rh)));
    const cx = (r.x0 + r.x1 + 1) / 2 * C, cy = (r.y0 + r.y1 + 1) / 2 * C;
    const roomTop = (r.y0 - 0.8) * C, spare = (h - top) - rh * zoom;
    // portrait phones: hug the TV and leave the spare space at the bottom for the thumbs; otherwise centre it
    const anchorY = spare > 40 && h > w ? roomTop - (top - h / 2) / zoom : cy - top / 2 / zoom;
    return { zoom, x: cx, y: anchorY };
  }
  applyZoom(mode?: ZoomMode) {
    if (mode) this.zoomMode = mode;
    const w = this.scale.width, h = this.scale.height;
    if (this.menu) { this.cameras.main.setZoom(this.menuView().zoom); this.makeLightTexture(); this.fitLight(); return; }
    // short side shows viewCells of 40px tiles; default is zoomed in so wall-buys and zombies read on a phone
    this.cameras.main.setZoom(Math.max(0.55, Math.min(4.2, Math.min(w, h) / (this.viewCells() * 40))));
    this.makeLightTexture(); this.fitLight();
  }
  /** Resize / rotate: redo the viewport, zoom, light overlay and snap the follow so the player is centred again. */
  onResize() {
    const w = this.scale.width, h = this.scale.height, cam = this.cameras.main;
    if (cam.width !== w || cam.height !== h) cam.setSize(w, h);
    cam.setViewport(0, 0, w, h); cam.removeBounds(); cam.setDeadzone();
    this.applyZoom();
    if (!this.menu && this.viewP) { const pp = this.lerpPos(-1 - this.viewP.id, this.viewP.x, this.viewP.y); this.camX = pp.x; this.camY = pp.y; cam.centerOn(pp.x, pp.y); }
  }

  applyGunArt() {
    for (const s of this.stationObjs) {
      const st = this.level.stations[s.id];
      if (!st || st.kind !== 'gun') continue;
      if (!hasGunTex(this, st.ref)) { // our own side-profile picture, lying along the wall plaque
        const def = this.sim.level.guns[st.ref] || WEAPONS[st.ref], pq = ensurePlaqueTexture(this, st.ref, gunClass(st.ref, def), st.wall ? 44 : 38, st.wall ? 15 : 20);
        s.obj.setTexture(pq.key).setDisplaySize(pq.w, pq.h); continue;
      }
      s.obj.setTexture(gunTexKey(st.ref)).setDisplaySize(st.wall ? 42 : 40, st.wall ? 42 : 40);
    }
  }

  stationLabel(id: number): string {
    const s = this.level.stations[id];
    if (s.kind === 'howie') return 'Howie Knife · ' + s.cost;
    if (s.kind === 'gun') return (this.sim.level.guns[s.ref] || WEAPONS[s.ref]).name + ' · ' + s.cost;
    if (s.kind === 'perk') return PERKS[s.ref].name + ' · ' + s.cost;
    if (s.kind === 'power') return 'Power' + (s.cost ? ' · ' + s.cost : '');
    if (s.kind === 'bench') return 'Pack-a-Lunch · ' + s.cost;
    if (s.kind === 'nade') return 'Cling-tex · ' + s.cost;
    if (s.kind === 'clay') return 'Claymores · ' + s.cost;
    return 'Mystery Box · ' + (this.sim.level.box?.cost || 950);
  }

  // ---------- loop ----------
  /** One bad frame must not kill the loop: log it, keep going, and only give up if it keeps happening. */
  frameErrors: number[] = [];
  /** Visual correction offset (client): the sim position is always exact; this decays so a correction glides in, never snaps. */
  corr = { x: 0, y: 0 };
  perf = { frames: [] as number[], steps: [] as number[], corrErr: [] as number[], snaps: 0 };
  perfStats() {
    const q = (a: number[], k: number) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * k))] : 0; };
    const P = this.perf;
    return { n: P.frames.length, p50: q(P.frames, 0.5), p95: q(P.frames, 0.95), max: Math.max(0, ...P.frames), over50: P.frames.filter(x => x > 50).length,
      stepP95: q(P.steps, 0.95), stepMax: Math.max(0, ...P.steps), corrN: P.corrErr.length, corrMax: Math.max(0, ...P.corrErr), corrP95: q(P.corrErr, 0.95), snaps: P.snaps };
  }
  update(t: number, deltaMs: number) {
    try { this.update0(t, deltaMs); }
    catch (err) {
      const now = performance.now(); this.frameErrors = this.frameErrors.filter(x => now - x < 3000); this.frameErrors.push(now);
      (window as any).__gyReportError?.(err, this.frameErrors.length >= 8 ? 'fatal' : 'frame');
    }
  }
  update0(_t: number, deltaMs: number) {
    const P = this.perf; P.frames.push(deltaMs); if (P.frames.length > 900) P.frames.shift();
    this.fps = this.fps * 0.95 + (1000 / Math.max(1, deltaMs)) * 0.05;
    this.input2.pollPadPause();
    if (!this.menu && this.input2.takeAutoToggle()) this.onToggleAuto();
    if (this.input2.pauseRequested) { this.input2.pauseRequested = false; if (!this.over && !this.menu) this.setPaused(!this.paused); }
    // online games never pause the world: the pause menu just covers your screen
    if ((!this.paused || this.net) && !this.over) {
      // never try to catch up more than 4 ticks in a frame: on a slow phone that only makes the next frame slower (a spiral)
      this.acc += Math.min(deltaMs, 150) / 1000;
      let n = 0; const t0 = performance.now();
      while (this.acc >= DT && n < 4) {
        this.snapshot();
        const me = this.me, p0 = this.sim.world.players[me]; this.input2.tickAutoR(!!p0.moving, DT);
        const los = losFromPolys(this.sim.level.collision[p0.f]?.bullet || [], this.sim.world.doorsOpen);
        const cmd = this.paused ? { ...EMPTY_CMD, aim: Math.round(p0.ang * 1000) } : this.input2.sample(this.playerScreen(), this.init0.settings.assist ? (a: number) => aimAssist(this.sim.world, me, a) : undefined, this.sim.world, me, los);
        if (this.menu) this.menuStep(cmd);
        else if (this.net?.role === 'client') {
          const c = this.net.client!;
          c.sendInput(cmd); this.sim.predictMove(p0, cmd);
        } else if (this.net?.role === 'host') {
          const h = this.net.host!;
          this.sim.step(h.cmds(cmd, this.sim.world.players.length)); h.afterStep(this.sim.world);
          this.handleEvents(this.sim.world.events);
        } else {
          this.sim.step([cmd]);
          this.handleEvents(this.sim.world.events);
        }
        this.acc -= DT; n++;
      }
      if (n === 4) this.acc = Math.min(this.acc, DT); // drop the backlog: the game slows a little instead of spiralling
      if (n) { P.steps.push((performance.now() - t0) / n); if (P.steps.length > 900) P.steps.shift(); }
    }
    if (this.net?.role === 'client') this.clientSync();
    this.alpha = this.acc / DT;
    { const k = Math.exp(-Math.min(deltaMs, 100) / 1000 * 14); this.corr.x *= k; this.corr.y *= k; if (Math.abs(this.corr.x) + Math.abs(this.corr.y) < 0.05) this.corr.x = this.corr.y = 0; }
    this.draw(deltaMs / 1000);
  }
  /** Client: apply the newest snapshot, replay our unacknowledged inputs, play queued events,
      and place everyone else ~100 ms in the past between two snapshots. */
  clientSync() {
    const c = this.net!.client!, w = this.sim.world, me = w.players[this.me];
    if (c.fresh) {
      const px = me.x, py = me.y, pf = me.f;
      writeWorld(w, c.fresh, id => newPlayer(id, this.level, id));
      this.ensurePlayerSprites();
      for (const u of c.unacked(c.fresh)) this.sim.predictMove(me, u.c);
      // The sim position stays exact (authoritative + replayed inputs). The difference to where we were showing the player is
      // added to a visual offset that decays in ~70 ms, so a correction glides in instead of snapping back.
      const ex = px - me.x, ey = py - me.y, err = Math.hypot(ex, ey);
      if (me.f === pf && !me.downed) {
        if (err > 0.2) { this.perf.corrErr.push(err); if (this.perf.corrErr.length > 900) this.perf.corrErr.shift(); }
        if (err < 140) { this.corr.x += ex; this.corr.y += ey; } else { this.corr.x = this.corr.y = 0; this.perf.snaps++; } // a teleport-sized jump is not smoothed
      } else { this.corr.x = this.corr.y = 0; }
      c.fresh = null;
    }
    while (c.evQueue.length) this.handleEvents(c.evQueue.shift()!);
    const ip = c.interp(performance.now()); if (!ip) return;
    // everyone else ~100 ms in the past, blended between snapshots (extrapolated briefly when one is late)
    for (const z of w.zombies) {
      const q = remotePos(ip.a['Z' + z.id], ip.b['Z' + z.id], ip.t, 1, 2); if (q) { z.x = q.x; z.y = q.y; }
      this.prev.delete(z.id);
    }
    for (const pl of w.players) {
      if (pl.id === this.me) continue;
      const q = remotePos(ip.a['p' + pl.id], ip.b['p' + pl.id], ip.t, 0, 1); if (q) { pl.x = q.x; pl.y = q.y; }
      this.prev.delete(-1 - pl.id);
    }
    // thrown grenades fly smoothly too (bullets are sent once and flown locally)
    for (const n of w.nades) { const q = remotePos(ip.a['N' + n.id], ip.b['N' + n.id], Math.min(ip.t, 1), 0, 1); if (q) { n.x = q.x; n.y = q.y; } }
  }
  /** Title-screen room: strapped → wiggle both controls → free to walk → USE at the chair to sit. */
  /** O: hosting or joining a room frees you from the chair and stands you by the table; everyone in the room shows up here */
  lobbySeat = -1;
  lobbyAv = new Map<number, { sp: Phaser.GameObjects.Sprite; tag: Phaser.GameObjects.Text; x: number; y: number; a: number }>();
  lobbyTick() {
    const L = lobbyNet(), w = this.sim.world, p = w.players[0];
    if (L && this.lobbySeat !== L.seat) {
      this.lobbySeat = L.seat; this.menuS.mode = 'free';
      const s = lobbySpot(L.seat); p.x = s.x; p.y = s.y; p.ang = Math.atan2(MENU_CHAIR.y - 90 - s.y, MENU_CHAIR.x - s.x); // face the table
      this.menuNote = 'In the room. Walk around together; the host starts the game from the TV.'; this.menuNoteT = 4;
    }
    if (!L) { if (this.lobbySeat >= 0) { this.lobbySeat = -1; for (const v of this.lobbyAv.values()) { v.sp.destroy(); v.tag.destroy(); } this.lobbyAv.clear(); } return; }
    if (w.tick % 3 === 0) L.send(p.x, p.y, p.ang);
    const seen = new Set<number>();
    for (const [seat, name, x, y, a] of L.peers()) {
      seen.add(seat);
      let v = this.lobbyAv.get(seat);
      if (!v) { v = { sp: this.add.sprite(x, y, 'player').setDepth(4.5).setScale(spriteScale('player')), tag: this.add.text(x, y, name, { fontFamily: 'monospace', fontSize: '11px', color: '#bff5c8', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(7), x, y, a }; this.lobbyAv.set(seat, v); }
      v.x += (x - v.x) * 0.35; v.y += (y - v.y) * 0.35; v.a = a;
      v.sp.setPosition(v.x, v.y).setRotation(v.a); v.tag.setPosition(v.x, v.y - 24).setText(name);
    }
    for (const [seat, v] of this.lobbyAv) if (!seen.has(seat)) { v.sp.destroy(); v.tag.destroy(); this.lobbyAv.delete(seat); }
  }
  menuStep(cmd: ReturnType<Input['sample']>) {
    const w = this.sim.world, p = w.players[0], S = this.menuS, k = this.input2.keys;
    this.lobbyTick();
    w.roundState = 'break'; w.breakT = 99; // no rounds, no zombies, ever
    const mv = this.input2.touch.vec('move'), av = this.input2.touch.vec('aim');
    const kl = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0), kr = (k.has('arrowright') ? 1 : 0) - (k.has('arrowleft') ? 1 : 0);
    const left = kl || (Math.abs(mv.x) > 0.35 ? Math.sign(mv.x) : 0) || (Math.abs(cmd.mx) > 35 ? Math.sign(cmd.mx) : 0);
    const right = kr || (Math.abs(av.x) > 0.35 ? Math.sign(av.x) : 0);
    const ev = menuTick(S, { left, right, mx: cmd.mx / 100, my: cmd.my / 100, use: !!cmd.use, x: p.x, y: p.y });
    const held = S.mode !== 'free';
    this.sim.step([held ? { ...EMPTY_CMD, aim: -1571 } : { ...EMPTY_CMD, mx: cmd.mx, my: cmd.my, aim: cmd.aim, sprint: cmd.sprint, use: cmd.use }]);
    w.events.length = 0;
    if (ev === 'strain') { this.strainT = 0.22; this.shake = Math.max(this.shake, 6); this.burst(MENU_CHAIR.x + (left ? -14 : 14), MENU_CHAIR.y, 0, 4, 0x6a4a2a, 90, 2.5); }
    if (this.strainT > 0) this.strainT -= 1 / 30;
    if (held) {
      // thrash in the straps: the whole body jerks around the chair while straining
      const j = S.mode === 'strapped' && this.strainT > 0 ? 7 * (this.strainT / 0.22) : 0;
      p.x = MENU_CHAIR.x + (Math.random() - 0.5) * j; p.y = MENU_CHAIR.y + (Math.random() - 0.5) * j * 0.6;
      p.ang = -Math.PI / 2 + (Math.random() - 0.5) * j * 0.06; p.moving = false as any;
    }
    if (ev === 'snap' || ev === 'free') { this.shake = 12; this.cameras.main.flash(90, 255, 230, 200); this.burst(p.x, p.y, 0, 22, 0x8a5a30, 190, 3.5); AU.play('tear'); }
    if (ev === 'sit') AU.play('board');
    if (ev === 'lockers') {
      const had = (() => { try { return localStorage.getItem('gy_waffe') === '1'; } catch { return false; } })();
      try { localStorage.setItem('gy_waffe', '1'); } catch { /* private mode */ }
      this.menuNote = had ? 'The locker is empty. The Wunderwaffle is already waiting in the box.' : 'Something heavy hums inside the locker...\nWunderwaffle unlocked: it can come out of the box next game.';
      this.menuNoteT = 5; AU.play(had ? 'deny' : 'upgraded'); this.sparks(p.x + 24, p.y, 0, 18, 0x9fe8ff, 90);
    }
    if (ev === 'computer') { this.menuNote = 'C:\\> DIR /W\nGROANYARD.EXE   WAFFLE.DAT   NOVA6.LOG\nACCESS DENIED. Try the lockers.'; this.menuNoteT = 5; AU.play('buy'); }
    if (this.menuNoteT > 0) this.menuNoteT -= 1 / 30;
    const usable = menuUsable(S, p.x, p.y);
    const ub = document.getElementById('t-use'); if (ub) ub.classList.toggle('menu-off', !usable);
  }
  /** Drop-in: sprites / held guns / name tags for players that joined after the scene was built. */
  ensurePlayerSprites() {
    const ps = this.sim.world.players;
    while (this.pSprites.length < ps.length) this.pSprites.push(this.add.sprite(0, 0, 'player').setDepth(4.5));
    while (this.heldGuns.length < ps.length) this.heldGuns.push(this.add.image(0, 0, 'station_gun').setDepth(4.6).setVisible(false).setDisplaySize(20, 20));
    if (this.net) while (this.nameTags.length < ps.length) this.nameTags.push(this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '11px', color: '#bff5c8', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 1).setDepth(7).setVisible(false));
  }
  /** Every game is joinable (Dec 3, Artur): a solo game turns into the host the moment someone drops in. */
  becomeHost(net: NetInit) {
    if (this.menu || this.over) return;
    if (!this.net) {
      this.net = net;
      const p0 = this.sim.world.players[0]; if (p0 && net.names[0]) p0.name = net.names[0];
      document.getElementById('t-walkie')!.classList.toggle('hidden', false);
      this.ensurePlayerSprites();
    }
    this.wireDropIn();
  }
  /** Host: someone said hello while the game runs. Offer absent players' saved loadouts, else start them fresh. */
  wireDropIn() {
    const h = this.net?.host; if (!h || this.net!.role !== 'host') return;
    const g = () => ({ mapId: this.init0.mapId, seed: this.init0.seed, n: this.sim.world.players.length, names: this.sim.world.players.map(p => p.name), crews: this.sim.world.players.map(p => p.crew ?? 0) });
    const place = (seat: Seat, k: number) => {
      const w = this.sim.world, used = w.players.filter(p => !p.gone).map(p => p.crew ?? 0);
      const crew = pickCrew(used);
      let pi = -1;
      if (k >= 0 && w.players[k]?.gone) { if (this.sim.takeOver(k, seat.name, crew, true)) pi = k; }
      if (pi < 0) { pi = this.sim.addPlayer(seat.name, crew); }
      if (pi < 0) { const j = w.players.findIndex(p => p.gone); if (j >= 0 && this.sim.takeOver(j, seat.name, crew, false)) pi = j; }
      if (pi < 0) { h.refuse(seat, 'That game is full (4 players).'); return; }
      this.ensurePlayerSprites();
      h.admit(seat, pi, g());
      this.hud.banner(`${seat.name} joined`, w.round >= Sim.LATE_FROM_ROUND && k < 0 ? 'Dropped in with the ' + ((this.sim.level.guns as any)[Sim.LATE_GUN]?.name || 'Commando') : k >= 0 ? 'Took over a saved player' : '', CREW_CSS[crew]);
    };
    h.onJoinMid = seat => {
      const w = this.sim.world;
      const slots = w.players.map((p, k) => ({ p, k })).filter(x => x.p.gone && x.k > 0)
        .map(({ p, k }) => ({ k, name: p.name, points: p.points, round: w.round, weapons: p.weapons.map(s => ((this.sim.level.guns as any)[s.id]?.name || s.id) + (s.up ? ' (PaP)' : '')) }));
      if (slots.length) h.offer(seat, slots); else place(seat, -1);
    };
    h.onPick = (seat, k) => place(seat, k);
  }
  setPaused(v: boolean) { this.paused = v; this.input2.reset(); if (v) this.onPause(); }

  snapshot() {
    const w = this.sim.world;
    if (this.net?.role === 'client') { const p = w.players[this.me]; this.prev.set(-1 - p.id, { x: p.x, y: p.y }); return; }
    for (const z of w.zombies) this.prev.set(z.id, { x: z.x, y: z.y });
    for (const p of w.players) this.prev.set(-1 - p.id, { x: p.x, y: p.y });
  }
  lerpPos(id: number, x: number, y: number) {
    const q = this.prev.get(id), o = id === -1 - this.me && this.net?.role === 'client' ? this.corr : null;
    if (!q) return o ? { x: x + o.x, y: y + o.y } : { x, y };
    return { x: q.x + (x - q.x) * this.alpha + (o ? o.x : 0), y: q.y + (y - q.y) * this.alpha + (o ? o.y : 0) };
  }
  playerScreen() {
    const cam = this.cameras.main, p = this.sim.world.players[this.me];
    return { x: (p.x - cam.worldView.x) * cam.zoom, y: (p.y - cam.worldView.y) * cam.zoom };
  }

  // ---------- events -> sound, particles, lights ----------
  handleEvents(evs: SimEvent[]) {
    const mine = (e: SimEvent) => e.p === undefined || e.p === this.me;
    for (const e of evs) {
      // in co-op, only your own money, pain and shop sounds reach your screen
      if ((e.type === 'points' || e.type === 'hurt' || e.type === 'banner' || e.type === 'floor' || e.type === 'deny' || e.type === 'buy' || e.type === 'perk' || e.type === 'reload') && this.net && !mine(e)) continue;
      const f = e.f ?? this.viewFloor;
      switch (e.type) {
        case 'shot': AU.play('shot', e.s); this.flashes.push({ x: e.x!, y: e.y!, f, r: 190, power: 0.95, life: 0.07, max: 0.07 }); break;
        case 'hit': {
          const head = !!((e.p || 0) & 1), kill = !!((e.p || 0) & 2);
          AU.play('hit', head ? 'head' : undefined);
          this.bloodAt(e.x!, e.y!, f, e.a, head, kill);
          if (!this.gore) this.burst(e.x!, e.y!, f, 3, 0xfff2c0, 110, 2);
          break;
        }
        case 'kill': AU.play('kill', e.p ? 'head' : undefined); if (!this.gore) { this.burst(e.x!, e.y!, f, e.s === 'brute' ? 12 : 7, e.s === 'gremlin' ? 0xb8d050 : (e.s === 'skitter' ? 0xb070e0 : 0x7ee04a), 140, 3.5); } break;
        case 'knife': AU.play('knife'); break;
        case 'tear': if (f === this.viewP.f) AU.playTear(e.x!, e.y!); this.burst(e.x!, e.y!, f, 4, 0xb8864e, 90, 3); break;
        case 'board': AU.play('board'); break;
        case 'impact': this.burst(e.x!, e.y!, f, 2, 0xcfd6dc, 80, 2); break;
        case 'boom': AU.play('boom'); this.burst(e.x!, e.y!, f, 18, 0xff9a5c, 220, 4); this.flashes.push({ x: e.x!, y: e.y!, f, r: 300, power: 1, life: 0.3, max: 0.3 }); this.shake = Math.max(this.shake, 6); break;
        case 'bigboom': this.cameras.main.flash(250, 255, 240, 200); break;
        case 'hurt': AU.play('hurt'); this.shake = Math.max(this.shake, 5); this.cameras.main.flash(120, 120, 0, 0); break;
        case 'points': if (e.a) this.hud.popup(e.a); break;
        case 'banner': { const [t, s, c] = (e.s || '').split('|'); this.hud.banner(t, s, c); break; }
        case 'round': AU.play('round', e.s); break;
        case 'roundEnd': AU.play('roundEnd', e.s); break;
        case 'power': AU.play('power'); break;
        case 'buy': AU.play('buy'); break;
        case 'perk': AU.play('buy'); this.perkFx(e.s || '', e.x || 0, e.y || 0, f); break;
        case 'deny': AU.play('deny'); break;
        case 'power-up': AU.play('power-up', e.s); break;
        case 'reload': if (e.s === 'cancel') AU.stopReload(); else AU.play('reload', e.s); break;
        case 'groan': break; // idle groans are scheduled per zombie type on the client (Admin > Sound settings)
        case 'empty': if (e.p === this.me || (e.f === this.viewP.f && Math.hypot((e.x || 0) - this.viewP.x, (e.y || 0) - this.viewP.y) < 500)) AU.playGunEmpty(e.s || ''); break;
        case 'drop': AU.play('drop', e.s); break;
        case 'door': AU.play('door'); this.doorFx(e.x || 0, e.y || 0, f); break;
        case 'crate': AU.play('crate', e.s); this.crateFx(e.s || '', f); break;
        case 'wallbuy': this.wallBuyFx(e.x || 0, e.y || 0, f); break;
        case 'bench': AU.play('bench'); this.benchFx(e.x || 0, e.y || 0, f, 'start'); break;
        case 'upgraded': { AU.play('upgraded'); const pl = this.sim.world.players[e.p ?? this.me]; if (pl) this.benchFx(pl.x, pl.y, pl.f, 'done'); break; }
        case 'egg': AU.play('egg', e.s); break;
        case 'eggSong': AU.play('eggSong'); if (!AU.hasCustom('music_egg_song')) AU.playEggSong(this.level.egg?.song, this.level.egg?.volume ?? 0.6); break;
        case 'swipe': AU.play('swipe'); break;
        case 'trap': if (e.s === 'shot') { this.turretShots[e.p as number] = { x: (e as any).a, y: (e as any).b, t: this.sim.world.time }; break; } AU.play('trap', e.s); if (e.s === 'start' || e.s === 'zap' || e.s === 'zap_player') this.flashes.push({ x: e.x || 0, y: e.y || 0, f, r: 160, power: 0.7, life: 0.12, max: 0.12 }); break;
        case 'tele': AU.play('tele', e.s); if (e.s === 'short' || e.s === 'intrude') this.burst(e.x || 0, e.y || 0, f, 14, 0xc8e8ff, 180, 3); break;
        case 'nade':
          AU.play('nade', e.s);
          if (e.s === 'explode' || e.s === 'cooked') { this.burst(e.x || 0, e.y || 0, f, 18, 0xff9a5c, 220, 4); this.flashes.push({ x: e.x || 0, y: e.y || 0, f, r: 280, power: 1, life: 0.28, max: 0.28 }); this.shake = Math.max(this.shake, 6); }
          break;
        case 'clay':
          AU.play('clay', e.s);
          if (e.s === 'explode') { this.burst(e.x || 0, e.y || 0, f, 16, 0xffb060, 200, 4); this.flashes.push({ x: e.x || 0, y: e.y || 0, f, r: 260, power: 1, life: 0.25, max: 0.25 }); this.shake = Math.max(this.shake, 5); }
          break;
        case 'feel': AU.play('feel', e.s); break;
        case 'crawler': this.burst(e.x || 0, e.y || 0, f, 8, 0x7a2020, 90, 3); break;
        case 'gas': AU.play('gas'); break;
        case 'gameover': AU.play('gameover'); this.over = true; this.input2.reset(); this.input2.enabled = false; { const p = this.sim.world.players[this.me]; this.time.delayedCall(600, () => this.onGameOver({ round: this.sim.world.round, score: p.score, kills: p.kills })); } break;
      }
    }
  }
  // ---------- machine and room animation cues (all cosmetic: never read by the sim) ----------
  puff(x: number, y: number, f: number, n: number, color: number, speed: number, size: number, life = 0.9, grow = 14) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7);
      this.parts.push({ x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (0.7 + Math.random() * 0.5), max: life * 1.2, color, size, f, drag: 0.93, shape: 'puff', grow, rise: -8 });
    }
  }
  sparks(x: number, y: number, f: number, n: number, color: number, speed: number, size = 3, life = 0.8, rise = -40) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (0.6 + Math.random() * 0.6), max: life * 1.2, color, size: size * (0.7 + Math.random() * 0.6), f, drag: 0.94, shape: 'star', rise });
    }
  }
  chips(x: number, y: number, f: number, n: number, colors: number[], speed: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.7);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.5 + Math.random() * 0.5, max: 1, color: colors[i % colors.length], size: 2 + Math.random() * 3, f, drag: 0.9, shape: 'chip' });
    }
  }
  capParts() { if (this.parts.length > 600) this.parts.splice(0, this.parts.length - 600); }
  ring(x: number, y: number, f: number, r0: number, r1: number, color: number, life = 0.5, w = 3) { this.rings.push({ x, y, f, r0, r1, life, max: life, color, w }); if (this.rings.length > 24) this.rings.shift(); }
  doorFx(x: number, y: number, f: number) {
    this.capParts();
    this.puff(x, y, f, 14, 0xb9ab94, 70, 14, 1.3, 22);              // room dust rolling out as the barrier lets go
    this.puff(x, y, f, 8, 0x8a7b66, 40, 18, 1.6, 26);
    this.chips(x, y, f, 14, [0x7a5632, 0x9b7a4a, 0x5c4328, 0x8d8d8d], 150); // splinters and rubble
    this.flashes.push({ x, y, f, r: 150, power: 0.5, life: 0.18, max: 0.18 }); this.shake = Math.max(this.shake, 3);
  }
  crateFx(kind: string, f: number) {
    this.capParts();
    const w = this.sim.world, st = this.sim.level.stations[w.crate.station]; if (!st) return;
    const bx = st.x, by = st.y, bf = st.f;
    if (kind === 'spin') { this.ring(bx, by, bf, 8, 46, 0xffe27a, 0.6); this.sparks(bx, by, bf, 10, 0xfff0a0, 80); }
    else if (kind === 'ready') { this.ring(bx, by, bf, 6, 54, 0xfff6c0, 0.7, 4); this.sparks(bx, by, bf, 16, 0xffffff, 110); this.flashes.push({ x: bx, y: by, f: bf, r: 200, power: 0.8, life: 0.25, max: 0.25 }); }
    else if (kind === 'take') { this.sparks(bx, by, bf, 14, 0xffe27a, 90); this.ring(bx, by, bf, 6, 36, 0xffe27a, 0.4); }
    else if (kind === 'teddy') { this.puff(bx, by, bf, 16, 0xe9e2d4, 90, 14, 1.2, 24); this.puff(bx, by, bf, 6, 0xc9a06a, 50, 12, 1.0, 18); this.sparks(bx, by, bf, 8, 0xff9ac8, 100); this.ring(bx, by, bf, 6, 60, 0xffffff, 0.5); this.flashes.push({ x: bx, y: by, f: bf, r: 170, power: 0.6, life: 0.3, max: 0.3 }); }
    else if (kind === 'moved') { this.puff(bx, by, bf, 12, 0xe9e2d4, 70, 12, 1.0, 20); this.sparks(bx, by, bf, 18, 0xffe27a, 120); this.ring(bx, by, bf, 6, 64, 0xffe27a, 0.6); }
    void f;
  }
  wallBuyFx(x: number, y: number, f: number) { this.capParts(); this.puff(x, y, f, 7, 0xe6e3da, 45, 8, 0.7, 12); this.sparks(x, y, f, 8, 0xfff0a0, 70, 2.5, 0.6); this.ring(x, y, f, 4, 26, 0xfff0a0, 0.35, 2); }
  perkFx(perk: string, x: number, y: number, f: number) {
    this.capParts();
    const col: Record<string, number> = { ironhide: 0xff5a4a, quickhands: 0x5fe08a, secondwind: 0x5fb4ff, rapidpulse: 0xffa24a };
    const c = col[perk] ?? 0x9fe8ff;
    this.ring(x, y, f, 6, 52, c, 0.6, 3); this.ring(x, y, f, 3, 30, 0xffffff, 0.4, 2);
    this.sparks(x, y, f, 18, c, 110, 3, 0.9); this.puff(x, y, f, 6, c, 40, 10, 0.8, 16);
    this.flashes.push({ x, y, f, r: 210, power: 0.8, life: 0.3, max: 0.3 });
  }
  benchFx(x: number, y: number, f: number, phase: 'start' | 'done') {
    this.capParts();
    if (phase === 'start') { this.ring(x, y, f, 10, 44, 0xc58bff, 0.6, 3); this.sparks(x, y, f, 14, 0xd9b0ff, 70, 3, 1.1, -20); this.puff(x, y, f, 5, 0x7a4fb0, 25, 10, 1.0, 12); this.flashes.push({ x, y, f, r: 170, power: 0.6, life: 0.3, max: 0.3 }); }
    else { this.ring(x, y, f, 6, 70, 0xe0b8ff, 0.7, 4); this.ring(x, y, f, 4, 40, 0xffffff, 0.5, 2); this.sparks(x, y, f, 28, 0xe9c8ff, 150, 3.5, 1.1); this.puff(x, y, f, 8, 0xb070e8, 70, 12, 0.9, 20); this.flashes.push({ x, y, f, r: 280, power: 1, life: 0.35, max: 0.35 }); }
  }
  /** Things that keep going while a machine is busy: the box sparkles while it spins/waits, the PaP bench swirls while packing. */
  ambientFx(dt: number) {
    const w = this.sim.world, lv = this.sim.level, c = w.crate;
    this.crateT += dt;
    if (this.crateT > 0.07 && (c.state === 'spin' || c.state === 'ready')) {
      this.crateT = 0; const st = lv.stations[c.station];
      if (st) {
        const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 16;
        this.parts.push({ x: st.x + Math.cos(a) * r, y: st.y + Math.sin(a) * r, vx: 0, vy: 0, life: 0.7, max: 0.8, color: c.state === 'spin' ? 0xffe27a : 0xffffff, size: 2.5 + Math.random() * 2, f: st.f, drag: 0.95, shape: 'star', rise: -34 });
      }
    }
    for (const pl of w.players) for (const ws of pl.weapons) if (ws.upT > 0 && Math.random() < dt * 14) {
      const a = Math.random() * Math.PI * 2;
      this.parts.push({ x: pl.x + Math.cos(a) * 14, y: pl.y + Math.sin(a) * 14, vx: Math.cos(a + 1.57) * 30, vy: Math.sin(a + 1.57) * 30, life: 0.6, max: 0.7, color: 0xd9b0ff, size: 2.5, f: pl.f, drag: 0.96, shape: 'star', rise: -26 });
    }
  }
  burst(x: number, y: number, f: number, n: number, color: number, speed: number, size: number) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8);
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.35 + Math.random() * 0.3, max: 0.6, color, size: size * (0.6 + Math.random() * 0.6), f, drag: 0.9 });
    }
    if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
  }
  bloodAt(x: number, y: number, f: number, ang: number | undefined, head: boolean, kill: boolean) {
    const plan = bloodPlan({ gore: this.gore, head, kill });
    if (!plan) return;
    const a0 = ang ?? Math.random() * Math.PI * 2;
    for (let i = 0; i < plan.particles; i++) {
      const a = a0 + (Math.random() - 0.5) * plan.cone, s = plan.speed * (0.4 + Math.random() * 0.8);
      const col = plan.colors[i % plan.colors.length];
      this.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.28 + Math.random() * 0.25, max: 0.55, color: col, size: plan.size * (0.6 + Math.random() * 0.6), f, drag: 0.88 });
    }
    const life = 48 + Math.random() * 36;
    this.splats.push({ x: x + Math.cos(a0) * 4, y: y + Math.sin(a0) * 4, f, r: plan.decalR * (0.85 + Math.random() * 0.4), c: plan.colors[0], life, max: life, ang: a0, kind: (head ? 2 : 0) + (kill ? 1 : 0) } as any);
    if (kill) {
      this.splats.push({ x: x + Math.cos(a0 + 0.6) * 10, y: y + Math.sin(a0 + 0.6) * 10, f, r: plan.decalR * 0.6, c: plan.colors[1] || plan.colors[0], life: life * 0.8, max: life * 0.8, ang: a0 + 0.6, kind: 3 } as any);
    }
    const cap = decalCap(this.init0.settings.quality);
    while (this.splats.length > cap) this.splats.shift();
  }
  ensurePropTex() {
    for (const [id, d] of Object.entries(PROP_DEFS)) {
      const key = 'prop:' + id;
      if (this.textures.exists(key)) continue;
      const g = this.make.graphics({}, false);
      const w = 48, h = 32;
      g.fillStyle(d.color, d.group === 'overlay' || d.group === 'decor' ? 0.8 : 1);
      if (d.group === 'decor' || d.group === 'overlay') g.fillEllipse(w/2, h/2, w * 0.9, h * 0.7);
      else g.fillRoundedRect(2, 4, w - 4, h - 8, 3);
      g.lineStyle(1, 0x111111, 0.8).strokeRoundedRect(2, 4, w - 4, h - 8, 3);
      g.generateTexture(key, w, h); g.destroy();
    }
    if (!this.textures.exists('egg_meteor')) {
      const g = this.make.graphics({}, false);
      g.fillStyle(0x6a5a3a, 1).fillCircle(12, 12, 10);
      g.fillStyle(0xb8e070, 0.9).fillCircle(12, 12, 4);
      g.lineStyle(2, 0xd8ff90, 0.8).strokeCircle(12, 12, 11);
      g.generateTexture('egg_meteor', 24, 24); g.destroy();
    }
  }
  spawnProps() {
    for (const im of this.propImgs) im.im.destroy();
    this.propImgs = [];
    this.level.map.floors.forEach((f, fi) => {
      for (const p of f.props || []) {
        const d = PROP_DEFS[p.kind]; if (!d) continue;
        const { w, h, rot } = propSize(p);
        const depth = (d.group === 'decor' || d.group === 'overlay') ? 0.6 : 2.2;
        if (PROP_ART_KINDS.has(p.kind) && (PROC_PROPS || !art.real.has('prop:' + p.kind))) {
          // drawn-in-code furniture: true scale, the right facing, shadow by height
          const face = faceOf(p), { uw, uh } = propDims(p), key = propArtKey(p.kind, face, uw, uh);
          let meta = PROP_ART_META.get(key);
          if (!meta) {
            const r = renderPropArt(p.kind, face, uw, uh, (p.x * 7 + p.y * 13) | 0, 2);
            if (r) { if (!this.textures.exists(key)) this.textures.addCanvas(key, r.canvas); meta = { ox: r.ox, oy: r.oy, fw: r.fw, fh: r.fh }; PROP_ART_META.set(key, meta); }
          }
          if (meta) {
            const tex = this.textures.get(key).getSourceImage() as HTMLCanvasElement;
            // centre of the art, turned with the prop around its own centre (45° steps, same as the editor)
            const ar = propArtRot(p), ex = -meta.fw / 2 - meta.ox + tex.width / 4, ey = -meta.fh / 2 - meta.oy + tex.height / 4, cs = Math.cos(ar), sn = Math.sin(ar);
            const im = this.add.image(p.x + ex * cs - ey * sn, p.y + ex * sn + ey * cs, key).setRotation(ar).setDepth(d.ht && d.ht >= 0.75 ? 2.25 : depth).setDisplaySize(tex.width / 2, tex.height / 2);
            this.propImgs.push({ im, f: fi });
            continue;
          }
        }
        const im = this.add.image(p.x, p.y, 'prop:' + p.kind).setDepth(depth).setRotation(rot);
        // painted sprites keep their own proportions: same area as the footprint
        const fr = im.frame, real = art.real.has('prop:' + p.kind);
        if (real && fr.width > 0 && fr.height > 0) { const boost = p.kind === 'seats' ? 1.15 : d.group === 'decor' || d.group === 'overlay' ? 1.1 : 1.6; im.setScale(Math.sqrt((w * h) / (fr.width * fr.height)) * boost); }
        else im.setDisplaySize(w, h);
        if (d.group === 'overlay') im.setAlpha(0.55);
        else if (d.group === 'decor') im.setAlpha(0.9);
        this.propImgs.push({ im, f: fi });
      }
    });
  }
  spawnEggs() {
    for (const e of this.eggImgs) { e.im.destroy(); e.glow.destroy(); }
    this.eggImgs = [];
    for (const e of this.level.eggs) {
      const em = (e as any).m || 1, ea = (e as any).ang || 0; // AS: sized + turned
      const glow = this.add.image(e.x, e.y, 'egg_meteor').setDepth(2.3).setDisplaySize(34 * em, 34 * em).setAlpha(0.35).setTint(0xc8ff80).setRotation(ea);
      const im = this.add.image(e.x, e.y, 'egg_meteor').setDepth(2.4).setDisplaySize(18 * em, 18 * em).setRotation(ea);
      this.eggImgs.push({ im, glow, id: e.id, f: e.f });
    }
  }


  spawnFeels() {
    for (const e of this.feelImgs) { e.im.destroy(); e.glow.destroy(); }
    this.feelImgs = [];
    if (!this.textures.exists('feel_reel')) {
      const g = this.make.graphics({}, false);
      g.fillStyle(0xe8c44a, 1).fillCircle(12, 12, 11);
      g.fillStyle(0x3a2a10, 1).fillCircle(12, 12, 4);
      g.lineStyle(2, 0xfff0a0, 0.9).strokeCircle(12, 12, 11);
      g.generateTexture('feel_reel', 24, 24); g.destroy();
    }
    for (const e of this.level.feels) {
      const glow = this.add.image(e.x, e.y, 'feel_reel').setDepth(2.3).setDisplaySize(32, 32).setAlpha(0.4).setTint(0xffe07a);
      const im = this.add.image(e.x, e.y, 'feel_reel').setDepth(2.4).setDisplaySize(18, 18);
      this.feelImgs.push({ im, glow, id: e.id, f: e.f });
    }
  }

  // ---------- drawing ----------
  draw(dt: number) {
    const w = this.sim.world, lv = this.level, me = w.players[this.me], p = this.viewP, pf = p.f;
    this.viewFloor = pf;
    this.floorImgs.forEach((im, i) => im.setVisible(i === pf));
    const pp = this.lerpPos(-1 - p.id, p.x, p.y), cam = this.cameras.main;
    // the player always sits at the exact screen centre (no look-ahead, no lift, no lerp: pp is already smoothed)
    if (cam.width !== this.scale.width || cam.height !== this.scale.height) this.onResize();
    this.camX = pp.x; this.camY = pp.y;
    let sx = 0, sy = 0; if (this.shake > 0) { sx = (Math.random() - 0.5) * this.shake; sy = (Math.random() - 0.5) * this.shake; this.shake = Math.max(0, this.shake - dt * 30); }
    if (this.menu) { const mv = this.menuView(); if (Math.abs(cam.zoom - mv.zoom) > 0.01) this.applyZoom(); cam.centerOn(mv.x + sx, mv.y + sy); }
    else cam.centerOn(this.camX + sx, this.camY + sy);
    // doors, stations
    for (const d of this.doorObjs) { const vis = d.f === pf && !w.doorsOpen[d.id]; for (const im of d.imgs) im.setVisible(vis); }
    const pr0 = me && !me.out && this.sim.prompt(me);
    const nearId = pr0 && /^(gun|howie|perk|bench|crate|power|nade|clay)$/.test(pr0.kind) ? pr0.ref : -1;
    for (const q of this.wallPlaques) q.g.setVisible(q.f === pf);
    for (const s of this.stationObjs) {
      let vis = s.f === pf;
      if (s.kind === 'crate' && s.id !== w.crate.station) { s.obj.setVisible(vis).setAlpha(0.25); s.label.setVisible(false); continue; }
      s.obj.setVisible(vis); s.label.setVisible(vis);
      const st = lv.stations[s.id];
      const glow = nearId === s.id;
      if (st.power && !w.power) s.obj.setAlpha(0.55); else s.obj.setAlpha(glow ? 1 : 0.95);
      if (glow) s.obj.setTint(0xffe9a0); else s.obj.clearTint();
      if (s.kind === 'crate' && w.crate.state !== 'idle') s.label.setText(w.crate.state === 'spin' ? '? ? ?' : (w.crate.weapon === 'teddy' ? 'The box is moving!' : (w.crate.weapon === CHIMP.id ? { name: CHIMP.name + ' x' + CHIMP.per } : this.sim.level.guns[w.crate.weapon] || WEAPONS[w.crate.weapon] || { name: '?' }).name + ' - take it!'));
      else if (s.kind === 'crate') s.label.setText(this.stationLabel(s.id));
    }
    // boards and window state
    const g = this.dyn; g.clear();
    for (const s of this.stationObjs) {
      if (!s.obj.visible) continue;
      if (s.kind !== 'gun' && s.kind !== 'howie' && s.kind !== 'perk' && s.kind !== 'bench' && s.kind !== 'crate') continue;
      const pulse = 0.45 + 0.25 * Math.sin(w.time * 3 + s.id);
      g.lineStyle(2, s.kind === 'howie' ? 0xc9a44a : 0xd8c48a, pulse);
      const wl = s.kind === 'gun' ? lv.stations[s.id]?.wall : undefined, along = wl === 'e' || wl === 'w';
      const hw = wl ? (along ? 10 : 25) : 22, hh = wl ? (along ? 25 : 10) : 22;
      g.strokeRoundedRect(s.obj.x - hw, s.obj.y - hh, hw * 2, hh * 2, 4);
    }
    const c = w.crate;
    if (c.hintX && (c.state === 'flee' || c.weapon === 'teddy' || c.uses > 0) && c.hintF === pf) {
      const pulse = 0.6 + 0.4 * Math.sin(w.time * 6);
      g.fillStyle(0xffe27a, pulse).lineStyle(2, 0x3a2a10, 1);
      g.fillTriangle(c.hintX, c.hintY - 18, c.hintX - 10, c.hintY, c.hintX + 10, c.hintY);
    }

    for (const win of lv.windows) {
      if (win.f !== pf) continue;
      const b = w.boards[win.id], horiz = win.dir[1] !== 0;
      // AB: side-by-side window cells are one window: one stretched frame (jambs only at the ends) and continuous boards
      const xs = win.cells.map(c => c[0]), ys = win.cells.map(c => c[1]);
      const X0 = Math.min(...xs) * C, Y0 = Math.min(...ys) * C, L = horiz ? (Math.max(...xs) + 1) * C - X0 : (Math.max(...ys) + 1) * C - Y0;
      if (horiz) {
        const yc = Y0 + C / 2;
        g.fillStyle(0x2a2118, 1).fillRect(X0, yc - 7, L, 14);
        g.fillStyle(0x6b5640, 1).fillRect(X0, yc - 6, L, 4); g.fillStyle(0x3d3024, 1).fillRect(X0, yc - 2, L, 7);
        g.fillStyle(0x8a7458, 1).fillRect(X0, yc - 7, L, 1.5);
        g.fillStyle(0x1b1510, 1).fillRect(X0, yc - 10, 5, 20).fillRect(X0 + L - 5, yc - 10, 5, 20);
      } else {
        const xc = X0 + C / 2;
        g.fillStyle(0x2a2118, 1).fillRect(xc - 7, Y0, 14, L);
        g.fillStyle(0x6b5640, 1).fillRect(xc - 6, Y0, 4, L); g.fillStyle(0x3d3024, 1).fillRect(xc - 2, Y0, 7, L);
        g.fillStyle(0x8a7458, 1).fillRect(xc - 7, Y0, 1.5, L);
        g.fillStyle(0x1b1510, 1).fillRect(xc - 10, Y0, 20, 5).fillRect(xc - 10, Y0 + L - 5, 20, 5);
      }
      if (b <= 0) for (const [cx, cy] of win.cells) {
        const x0 = cx * C, y0 = cy * C;
        g.fillStyle(0xbfe3ee, 0.55);
        for (let k = 0; k < 4; k++) { const t = 6 + k * 8; if (horiz) g.fillTriangle(x0 + t, y0 + C / 2 - 6, x0 + t + 5, y0 + C / 2 - 6, x0 + t + 2, y0 + C / 2 - 12 - (k % 2) * 3); else g.fillTriangle(x0 + C / 2 - 6, y0 + t, x0 + C / 2 - 6, y0 + t + 5, x0 + C / 2 - 12 - (k % 2) * 3, y0 + t + 2); }
      }
      if (b <= 0) { g.fillStyle(0x9a7044, 1); if (horiz) { g.fillRect(X0 + 2, Y0 + C / 2 - 14, 4, 6); g.fillRect(X0 + L - 6, Y0 + C / 2 + 8, 4, 6); } else { g.fillRect(X0 + C / 2 - 14, Y0 + 2, 6, 4); g.fillRect(X0 + C / 2 + 8, Y0 + L - 6, 6, 4); } }
      for (let i = 0; i < b; i++) {
        const o = (i - 2.5) * 6;
        g.fillStyle(0x9a7044, 1);
        if (horiz) g.fillRect(X0 + 2, Y0 + C / 2 + o - 2, L - 4, 4); else g.fillRect(X0 + C / 2 + o - 2, Y0 + 2, 4, L - 4);
      }
    }
    // decals
    this.decals.clear();
    for (let i = this.splats.length - 1; i >= 0; i--) {
      const s = this.splats[i];
      if (s.life != null && s.max) { s.life -= dt; if (s.life <= 0) { this.splats.splice(i, 1); continue; } }
      if (s.f !== pf) continue;
      const a = s.life != null && s.max ? 0.75 * Math.min(1, s.life / Math.min(8, s.max || 8)) : 0.6;
      const fade = s.life != null && s.max && s.life < 6 ? s.life / 6 : 1;
      const ang = (s as any).ang || 0, kind = (s as any).kind || 0;
      this.decals.fillStyle(s.c, a * fade);
      this.decals.fillEllipse(s.x, s.y, s.r * (1.6 + (kind % 3) * 0.35), s.r * 0.7);
      // directional spray + drip
      this.decals.fillEllipse(s.x + Math.cos(ang) * s.r * 0.8, s.y + Math.sin(ang) * s.r * 0.8, s.r * 0.9, s.r * 0.45);
      this.decals.fillCircle(s.x + Math.cos(ang + 1.4) * s.r * 0.5, s.y + Math.sin(ang + 1.4) * s.r * 0.9, s.r * 0.28);
      this.decals.fillCircle(s.x + Math.cos(ang) * s.r * 1.4, s.y + Math.sin(ang) * s.r * 1.6, s.r * 0.18);
      this.decals.fillRect(s.x - 1, s.y, 2, s.r * (0.8 + (kind % 2) * 0.6));
    }
    // drops
    const seenDrops = new Set<number>();
    for (const d of w.drops) {
      seenDrops.add(d.id);
      let im = this.dropSprites.get(d.id);
      if (!im) { im = this.add.image(d.x, d.y, 'drop_' + d.type).setDepth(4).setDisplaySize(46, 46); this.dropSprites.set(d.id, im); }
      im.setVisible(d.f === pf && !(d.t < 5 && Math.floor(d.t * 6) % 2 === 0)).setPosition(d.x, d.y + Math.sin(w.time * 4 + d.id) * 3);
    }
    for (const [id, im] of this.dropSprites) if (!seenDrops.has(id)) { im.destroy(); this.dropSprites.delete(id); }
    AU.setPowerHum(!this.menu && !this.paused && !this.over && w.drops.length > 0);
    // zombies — cull off-screen, cap fully animated sprites for phones
    const seen = new Set<number>();
    const view = this.cameras.main.worldView, margin = 90;
    const ranked: { z: Zombie; d: number }[] = [];
    for (const z of w.zombies) {
      if (z.f !== pf) continue;
      if (z.x < view.x - margin || z.x > view.x + view.width + margin || z.y < view.y - margin || z.y > view.y + view.height + margin) continue;
      ranked.push({ z, d: (z.x - p.x) * (z.x - p.x) + (z.y - p.y) * (z.y - p.y) });
    }
    ranked.sort((a, b) => a.d - b.d);
    const ANIM_CAP = 28;
    const live = new Set(ranked.slice(0, ANIM_CAP).map(r => r.z.id));
    for (const z of w.zombies) {
      seen.add(z.id);
      let sp = this.zSprites.get(z.id);
      const key = zombieSheetKey(z);
      if (!sp) { sp = this.add.sprite(z.x, z.y, key).setDepth(4); this.zSprites.set(z.id, sp); }
      if (sp.texture.key !== key && this.textures.exists(key)) sp.setTexture(key);
      sp.setScale(spriteScale(key));
      const q = this.lerpPos(z.id, z.x, z.y);
      const show = z.f === pf && z.x > view.x - margin && z.x < view.x + view.width + margin && z.y > view.y - margin && z.y < view.y + view.height + margin;
      sp.setVisible(show).setPosition(q.x, q.y).setRotation(z.ang);
      const action = z.dieT > 0 ? 'death' : z.hitT > 0 ? 'hit' : z.swipe > 0 ? 'attack' : z.state === 'tear' ? 'tear' : (z.tier === 'run' || z.tier === 'sprint') ? 'run' : 'walk';
      if (show && (live.has(z.id) || z.dieT > 0)) this.animate(sp, key, action, z);
      if (z.hitT > 0) { if (this.gore) sp.setTint(0xff3a3a); else sp.setTintFill(0xffffff); }
      else if (show && !this.menu && this.lastLights.length) {
        // zombies standing in darkness are pitch-black silhouettes; they get their colours back as light reaches them
        const tint = silhouetteTint(lightAt(q.x, q.y, this.lastLights, (cx, cy) => this.sim.lightBlock(pf, cx, cy), C));
        if (tint === null) sp.clearTint(); else if (tint === 0) sp.setTintFill(0x000000); else sp.setTint(tint);
      } else sp.clearTint();
    }
    for (const [id, sp] of this.zSprites) if (!seen.has(id)) { sp.destroy(); this.zSprites.delete(id); this.prev.delete(id); }
    // players
    w.players.forEach((pl, i) => {
      const sp = this.pSprites[i], q = this.lerpPos(-1 - pl.id, pl.x, pl.y);
      sp.setVisible(pl.f === pf && !pl.out).setPosition(q.x, q.y).setRotation(pl.ang).setScale(spriteScale('player'));
      const tag = this.nameTags[i], crew = (pl.crew ?? i) % 4;
      if (tag) tag.setVisible(pl.id !== this.me && pl.f === pf && !pl.out).setPosition(q.x, q.y - 20).setText((isTalking(pl.name) ? '🔊 ' : '') + (pl.downed ? `${pl.name} · DOWN` : pl.name)).setColor(pl.downed ? '#ff8080' : CREW_CSS[crew]);
      if (!this.menu && this.net && pl.f === pf && !pl.out) { g.lineStyle(2.5, CREW_COLORS[crew], pl.downed ? 0.5 : 0.85).strokeEllipse(q.x, q.y + 3, 30, 22); }
      sp.setAlpha(pl.downed ? 0.45 : pl.inv > 0 && Math.floor(w.time * 10) % 2 === 0 ? 0.5 : 1);
      this.animate(sp, 'player', pl.downed ? 'down' : pl.firedT > 0 ? 'shoot' : pl.reloadT > 0 ? 'reload' : pl.moving ? 'walk' : 'idle', null);
      const held = this.heldGuns[i], ws = pl.weapons[pl.cur], id = ws && ws.id;
      const show = !!(id && pl.f === pf && !pl.out && !pl.downed);
      if (held) {
        held.setVisible(show && !this.menu);
        if (show && id) {
          const def = this.sim.level.guns[id] || WEAPONS[id];
          if (hasGunTex(this, id)) { // a gun with its own uploaded picture keeps the simple placement
            const key = holdKeyFor(this, id, def);
            if (held.texture.key !== key && this.textures.exists(key)) held.setTexture(key);
            const pose = heldPose(pl.ang, gunClass(id, def), pl.firedT, pl.reloadT);
            held.setOrigin(0.5, 0.5).setFlipY(false).setPosition(q.x + pose.hx, q.y + pose.hy).setRotation(pose.rot).setDisplaySize(pose.w, pose.h);
          } else {
            const key = ensureSheetTexture(this, id, gunClass(id, def), !!ws.up), hp = heldPlace(id, gunClass(id, def), pl.ang, pl.firedT, pl.reloadT);
            if (held.texture.key !== key) held.setTexture(key);
            held.setOrigin(hp.ox, hp.oy).setFlipY(hp.flipY).setPosition(q.x + hp.hx, q.y + hp.hy).setRotation(hp.rot).setDisplaySize(hp.dw, hp.dh);
          }
        }
      }
    });
    // readable silhouettes on dark floors: player blue, enemies red
    for (const pl of w.players) {
      if (pl.f !== pf || pl.out || this.menu) continue;
      g.lineStyle(2, pl.id === this.me ? 0x4aa8ff : 0x5ee07a, 0.95);
      const q = this.lerpPos(-1 - pl.id, pl.x, pl.y);
      g.strokeCircle(q.x, q.y, (pl.r || 10) + 3);
    }
    g.lineStyle(2, 0xff3a3a, 0.9);
    for (const z of w.zombies) {
      if (z.f !== pf || z.hp <= 0) continue;
      const q = this.lerpPos(z.id, z.x, z.y);
      g.strokeCircle(q.x, q.y, (z.r || 10) + 2);
    }
    for (const p of this.propImgs) p.im.setVisible(p.f === pf);
    for (const e of this.eggImgs) {
      const st = w.eggs.find(q => q.id === e.id);
      const vis = e.f === pf;
      const pulse = 0.35 + 0.25 * Math.sin(w.time * (st && st.on ? 8 : 4));
      e.im.setVisible(vis).setAlpha(st && st.on ? 1 : 0.9);
      e.glow.setVisible(vis).setAlpha(st && st.on ? 0.7 : pulse).setScale(st && st.hold ? 1.2 + st.hold : (st && st.on ? 1.3 : 1));
    }
    for (const e of this.feelImgs) {
      const st = w.feels.find(q => q.id === e.id);
      const vis = e.f === pf && !(st && st.on);
      const pulse = 0.4 + 0.3 * Math.sin(w.time * 5);
      e.im.setVisible(vis);
      e.glow.setVisible(vis).setAlpha(pulse).setScale(st && st.hold ? 1.2 + st.hold : 1);
    }
    // bullets, muzzle flashes, particles
    const fx = this.fxg; fx.clear();
    { // tracers start at the barrel of whoever fired and merge onto the true path within ~28 px
      const keep = new Map<number, { ox: number; oy: number; dx: number; dy: number }>();
      for (const b of w.bullets) {
        if (b.f !== pf) continue;
        let o = this.bulletOrigin.get(b.id);
        if (!o) {
          const own = w.players.find(pl => pl.id === b.owner); o = { ox: b.x, oy: b.y, dx: 0, dy: 0 };
          if (own && own.f === pf && own.weapons[own.cur]) { const id = own.weapons[own.cur].id, def = this.sim.level.guns[id] || WEAPONS[id], q = this.lerpPos(-1 - own.id, own.x, own.y), mp = this.muzzleOf(own, id, def, gunClass(id, def)); o.dx = q.x + mp.x - b.x; o.dy = q.y + mp.y - b.y; }
        }
        keep.set(b.id, o);
        const k = Math.max(0, 1 - Math.hypot(b.x - o.ox, b.y - o.oy) / 28), sx = o.dx * k, sy = o.dy * k;
        fx.lineStyle(b.up ? 3 : 2, b.up ? 0xc58bff : 0xffe27a, 1); fx.lineBetween(b.x + sx, b.y + sy, b.x - b.vx * 0.018 + sx, b.y - b.vy * 0.018 + sy);
      }
      this.bulletOrigin = keep;
    }
    for (const n of w.nades) if (n.f === pf && n.kind === 'chimp') {
      // AO: Clangin' Chimp (original art, drawn in code): a little brown monkey, gold cymbals clapping while it lures
      const clap = n.lure ? Math.abs(Math.sin(w.time * 14)) : 0.6, sx = 4 + clap * 5;
      fx.fillStyle(0x6b4423, 1).fillCircle(n.x, n.y + 2, 6).fillCircle(n.x, n.y - 6, 4.5);
      fx.fillStyle(0xe8c49a, 1).fillCircle(n.x, n.y - 5, 2.6);
      fx.fillStyle(0xffd84a, 1).fillEllipse(n.x - sx, n.y - 1, 3, 8).fillEllipse(n.x + sx, n.y - 1, 3, 8);
      fx.fillStyle(0xc0392b, 1).fillRect(n.x - 3, n.y - 11, 6, 2.5);
      if (n.lure) fx.lineStyle(1.5, 0xffe27a, 0.5 * clap).strokeCircle(n.x, n.y, 12 + clap * 10);
      continue;
    }
    for (const n of w.nades) if (n.f === pf && n.kind === 'bolt') {
      // AP: stuck crossbow bolt, blinking; a PaP bolt pulses a lure ring like the chimp
      const blink = Math.floor(w.time * (n.fuse < 1 ? 16 : 6)) % 2 === 0;
      fx.fillStyle(0x3a2a1a, 1).fillRect(n.x - 5, n.y - 1, 10, 2);
      fx.fillStyle(blink ? 0xff3030 : 0x801010, 1).fillCircle(n.x, n.y, 2.5);
      if (n.lure) fx.lineStyle(1.5, 0x7ad0ff, 0.5).strokeCircle(n.x, n.y, 10 + Math.abs(Math.sin(w.time * 10)) * 10);
    }
    for (const n of w.nades) if (n.f === pf && n.kind !== 'chimp' && n.kind !== 'bolt') {
      const col = 0xff6a3d;
      fx.fillStyle(col, 1).fillCircle(n.x, n.y, 5);
      fx.lineStyle(1, 0x222222, 0.8).strokeCircle(n.x, n.y, 5);
    }
    for (const m of w.mines) if (m.f === pf) {
      const a = m.ang, c = m.beep && Math.floor(w.time * 16) % 2 === 0 ? 0xff4040 : 0x6a8a4a;
      fx.fillStyle(c, 0.95);
      fx.fillTriangle(m.x + Math.cos(a) * 10, m.y + Math.sin(a) * 10, m.x + Math.cos(a + 2.4) * 7, m.y + Math.sin(a + 2.4) * 7, m.x + Math.cos(a - 2.4) * 7, m.y + Math.sin(a - 2.4) * 7);
    }
    if (p.nadeArmed && p.f === pf) {
      const dummy = { mx: 0, my: 0, aim: Math.round(p.ang * 1000), fire: false, use: false, reload: false, swap: false, nade: false, aiming: true, power: 70, sticky: false, clay: false } as any;
      const land = this.sim.nadeLanding(p, dummy);
      if (land && land.f === pf) {
        const pulse = 0.45 + 0.35 * Math.sin(w.time * 10);
        fx.lineStyle(2, 0xffe07a, pulse); fx.strokeCircle(land.x, land.y, 12);
        fx.fillStyle(0xffe07a, 0.15 * pulse).fillCircle(land.x, land.y, 12);
      }
      if (p.cookT > 0) {
        const frac = Math.min(1, p.cookT / NADE.fuse);
        fx.lineStyle(3, frac > 0.75 ? 0xff4040 : 0xffe07a, 0.9);
        fx.beginPath(); fx.arc(pp.x, pp.y - 22, 10, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2, false); fx.strokePath();
      }
    }
    w.players.forEach((pl, i) => {
      if (pl.firedT <= 0 || pl.f !== pf || pl.out) return;
      const ws = pl.weapons[pl.cur], id = ws && ws.id, def = id && (this.sim.level.guns[id] || WEAPONS[id]);
      const q = this.lerpPos(-1 - pl.id, pl.x, pl.y);
      const cls = gunClass(id || 'm1911', def || null), mp = this.muzzleOf(pl, id || 'm1911', def || null, cls);
      const mx = q.x + mp.x, my = q.y + mp.y;
      fx.fillStyle(0xfff0b0, 0.9).fillCircle(mx, my, 7); fx.fillStyle(0xffffff, 1).fillCircle(mx, my, 3);
    });
    for (let i = this.parts.length - 1; i >= 0; i--) {
      const q = this.parts[i]; q.life -= dt; if (q.life <= 0) { this.parts.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= Math.pow(q.drag, dt * 30); q.vy *= Math.pow(q.drag, dt * 30);
      if (q.rise) q.vy += q.rise * dt; if (q.grow) q.size += q.grow * dt;
      if (q.f !== pf) continue;
      const k = q.life / q.max;
      if (q.shape === 'puff') fx.fillStyle(q.color, 0.5 * Math.min(1, k * 1.4)).fillCircle(q.x, q.y, q.size * 0.6);
      else if (q.shape === 'star') { const a = Math.min(1, k * 1.6), r = q.size * (0.6 + 0.6 * k); fx.fillStyle(q.color, a * 0.35).fillCircle(q.x, q.y, r * 1.8); fx.fillStyle(q.color, a).fillRect(q.x - r, q.y - 0.7, r * 2, 1.4).fillRect(q.x - 0.7, q.y - r, 1.4, r * 2); fx.fillStyle(0xffffff, a).fillCircle(q.x, q.y, 1); }
      else fx.fillStyle(q.color, Math.min(1, k + 0.2)).fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i]; r.life -= dt; if (r.life <= 0) { this.rings.splice(i, 1); continue; }
      if (r.f !== pf) continue;
      const k = 1 - r.life / r.max, rad = r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - k, 2));
      fx.lineStyle(r.w, r.color, (1 - k) * 0.85).strokeCircle(r.x, r.y, rad);
    }
    this.ambientFx(dt);
    this.drawTrapsGasTele(fx, w, pf);
    // aim line for touch players (helps without a cursor)
    if (this.input2.usingTouch && this.input2.sticks.aim) { fx.lineStyle(1, 0xffffff, 0.25); fx.lineBetween(pp.x, pp.y, pp.x + Math.cos(p.ang) * 160, pp.y + Math.sin(p.ang) * 160); }
    if (this.input2.autoShoot && p === me && !me.out && !this.menu) {
      fx.lineStyle(2, 0x9fd0e8, 0.32); fx.strokeCircle(pp.x, pp.y, this.input2.autoR);
      fx.lineStyle(1, 0x9fd0e8, 0.12); fx.strokeCircle(pp.x, pp.y, this.input2.autoR - 4);
    }
    this.drawLights(dt);
    if (this.menu) { this.drawMenuText(pp); this.updateTouchSticks(); return; }
    this.drawOverlayUI(me, pp, pf);
    this.hud.update(this.sim, me.out ? null : this.sim.prompt(me), this.input2, this.me, this.net ? this.net.code : '');
    this.updateTouchSticks();
    if (this.debug) this.drawDebug();
  }


  drawMenuText(pp: { x: number; y: number }) {
    const t = this.menuTxt; if (!t) return;
    const S = this.menuS, z = this.cameras.main.zoom, touch = this.input2.usingTouch;
    const bar = (n: number, free: boolean) => free ? '[ FREE ]' : '[' + '#'.repeat(n) + '-'.repeat(Math.max(0, ARM_NEED - n)) + ']';
    let msg = '';
    if (S.mode === 'strapped') msg = `L ${bar(S.arms[0], S.free[0])}   R ${bar(S.arms[1], S.free[1])}`;
    else if (this.menuNoteT > 0) msg = this.menuNote;
    else if (S.mode === 'seated') msg = touch ? 'Push the left stick to stand up' : 'Move to stand up';
    else {
      const u = menuUsable(S, pp.x, pp.y), key = touch ? 'USE' : 'E';
      if (u === 'sit') msg = `Press ${key} to sit down`;
      else if (u === 'lockers') msg = `Press ${key} to search the lockers`;
      else if (u === 'computer') msg = `Press ${key} to use the computer`;
    }
    t.setText(msg).setVisible(!!msg).setPosition(pp.x, pp.y - 26).setScale(1 / Math.max(0.6, z));
  }

  spawnLogicFX() {
    const lv = this.level;
    for (const tr of lv.traps) {
      const c = trapCenter(tr);
      if (tr.kind === 'turret') continue;
      const im = this.add.image(c.x, c.y, 'station_trap').setDepth(2.4).setDisplaySize(32, 32);
      (im as any)._trapF = tr.f;
    }
    for (const tp of lv.telePads) this.add.image(tp.x, tp.y, 'station_pad').setDepth(2.3).setDisplaySize(32 * (tp.m || 1), 32 * (tp.m || 1)).setData('f', tp.f);
    if (lv.teleStage) this.add.image(lv.teleStage.x, lv.teleStage.y, 'station_tel').setDepth(2.3).setDisplaySize(32 * (lv.teleStage.m || 1), 32 * (lv.teleStage.m || 1)).setData('f', lv.teleStage.f);
  }

  drawTrapsGasTele(fx: Phaser.GameObjects.Graphics, w: any, pf: number) {
    const lv = this.level, t = w.time;
    for (let i = 0; i < lv.traps.length; i++) {
      const tr = lv.traps[i], st = w.traps[i]; if (tr.f !== pf) continue;
      const cells = trapCells(tr);
      if (tr.kind === 'turret') {
        const c = trapCenter(tr), sh = this.turretShots[i], live = !!(st && st.on);
        const ang = sh ? Math.atan2(sh.y - c.y, sh.x - c.x) : (live ? t * 1.5 : -Math.PI / 2);
        fx.fillStyle(0x1a1c1e, 0.9).fillCircle(c.x, c.y, 15);
        fx.fillStyle(live ? 0x5a6a50 : 0x3a3f44, 1).fillCircle(c.x, c.y, 11);
        fx.lineStyle(6, 0x22262a, 1).lineBetween(c.x, c.y, c.x + Math.cos(ang) * 20, c.y + Math.sin(ang) * 20);
        fx.lineStyle(2, 0x8a9096, 1).lineBetween(c.x, c.y, c.x + Math.cos(ang) * 20, c.y + Math.sin(ang) * 20);
        fx.fillStyle(live ? 0x9be26a : !w.power || (st && st.cd > 0) ? 0x7a3030 : 0xffd76a, 0.9).fillCircle(c.x, c.y, 3);
        if (sh && t - sh.t < 0.06) { fx.lineStyle(2, 0xffe27a, 0.9).lineBetween(c.x + Math.cos(ang) * 20, c.y + Math.sin(ang) * 20, sh.x, sh.y); fx.fillStyle(0xfff2b0, 0.9).fillCircle(c.x + Math.cos(ang) * 22, c.y + Math.sin(ang) * 22, 5); }
        continue;
      }
      if (st && st.on && tr.kind === 'fire') {
        for (const [cx, cy] of cells) for (let k = 0; k < 4; k++) {
          const fl = Math.sin(t * 23 + cx * 3 + k * 1.7), r = 9 + 5 * Math.abs(fl);
          fx.fillStyle(k % 2 ? 0xff7a1a : 0xffc23a, 0.55 + 0.25 * fl).fillCircle(cx * C + 8 + k * 8, cy * C + C / 2 + fl * 6, r);
        }
        continue;
      }
      if (st && st.on) {
        for (let k = 0; k < cells.length - 1; k++) {
          const a = cells[k], b = cells[k + 1];
          const ax = (a[0] + 0.5) * C, ay = (a[1] + 0.5) * C, bx = (b[0] + 0.5) * C, by = (b[1] + 0.5) * C;
          const jx = (Math.sin(t * 40 + k * 3) * 5), jy = (Math.cos(t * 37 + k) * 5);
          fx.lineStyle(3, 0xb8f0ff, 0.85); fx.lineBetween(ax, ay, bx + jx, by + jy);
          fx.lineStyle(1.5, 0xffffff, 0.9); fx.lineBetween(ax + jy, ay + jx, bx, by);
        }
        for (const [cx, cy] of cells) {
          fx.fillStyle(0x9fdfff, 0.25 + 0.2 * Math.sin(t * 20 + cx)).fillRect(cx * C, cy * C, C, C);
        }
      } else {
        const c = trapCenter(tr);
        const dim = !w.power || (st && st.cd > 0);
        const pulse = 0.45 + 0.25 * Math.sin(t * 3 + i);
        fx.lineStyle(3, dim ? 0x5a90aa : 0x9fdfff, dim ? 0.5 : pulse);
        for (let k = 0; k < cells.length - 1; k++) {
          const a = cells[k], b = cells[k + 1];
          fx.lineBetween((a[0] + 0.5) * C, (a[1] + 0.5) * C, (b[0] + 0.5) * C, (b[1] + 0.5) * C);
        }
        fx.fillStyle(dim ? 0x3a4a55 : 0x7ec8e8, dim ? 0.4 : 0.65).fillCircle(c.x, c.y, 10);
        fx.lineStyle(2, 0xd8f6ff, dim ? 0.4 : 0.85).strokeCircle(c.x, c.y, 12);
      }
    }
    for (const g of w.gases || []) if (g.f === pf) {
      const a = Math.max(0.12, g.t / 6);
      fx.fillStyle(0xb8d050, a * 0.45).fillCircle(g.x, g.y, g.r);
      fx.fillStyle(0xd8f070, a * 0.25).fillCircle(g.x + Math.sin(t * 3) * 6, g.y, g.r * 0.65);
    }
    const pulse = 0.4 + 0.3 * Math.sin(t * 4);
    const drawSpot = (s: any, color: number, on: boolean) => {
      if (!s || s.f !== pf) return;
      fx.lineStyle(2, color, on ? pulse : 0.3); fx.strokeCircle(s.x, s.y, TELE_RADIUS * 0.45);
      fx.fillStyle(color, on ? 0.2 : 0.08).fillCircle(s.x, s.y, 16);
    };
    lv.telePads.forEach((tp, i) => drawSpot(tp, (w.tele?.pads || 0) & (1 << i) ? 0x9be26a : 0x6aa0c8, w.tele && ((w.tele.phase === 'await_pad' && !((w.tele.pads || 0) & (1 << i))) || w.tele.phase === 'ready' || w.inPap)));
    drawSpot(lv.teleStage, 0xc8a0e8, w.tele && (w.tele.phase === 'ready' || w.tele.phase === 'idle' || w.tele.phase === 'windup') && w.power);
    if (w.feelDone) {
      for (const s of [...lv.telePads, lv.teleStage]) {
        if (!s || s.f !== pf) continue;
        const flick = 0.35 + 0.65 * Math.abs(Math.sin(t * 22 + s.x));
        fx.lineStyle(2, 0xfff2a0, flick); fx.strokeCircle(s.x, s.y, TELE_RADIUS * 0.5);
        for (let i = 0; i < 5; i++) {
          const a = t * 14 + i * 1.3, len = 18 + 16 * Math.abs(Math.sin(t * 30 + i));
          const x2 = s.x + Math.cos(a) * len, y2 = s.y + Math.sin(a) * len;
          const mx2 = s.x + (x2 - s.x) * 0.5 + Math.sin(t * 50 + i) * 6;
          const my2 = s.y + (y2 - s.y) * 0.5 + Math.cos(t * 47 + i) * 6;
          fx.lineStyle(1.5, i % 2 ? 0xffffff : 0x9fdfff, flick);
          fx.lineBetween(s.x, s.y, mx2, my2);
          fx.lineBetween(mx2, my2, x2, y2);
          fx.fillStyle(0xfff8d0, flick).fillCircle(x2, y2, 2);
        }
      }
    }
  }

  animate(sp: Phaser.GameObjects.Sprite, key: string, action: string, z: Zombie | null) {
    const name = key + ':' + action;
    if (art.anims.has(name)) { if (sp.anims.currentAnim?.key !== name) sp.play(name); return; }
    if (art.anims.has(key + ':walk') && action !== 'walk') { if (sp.anims.currentAnim?.key !== key + ':walk') sp.play(key + ':walk'); return; }
    // placeholder: a little waddle so movement still reads
    if (z) { const s = spriteScale(key), wob = Math.sin(this.sim.world.time * z.speed / 10 + z.id) * 0.06; sp.setScale(s * (1 + wob), s * (1 - wob)); }
  }

  drawLights(dt: number) {
    const w = this.sim.world, p = this.viewP, pf = p.f, cam = this.cameras.main;
    const blocks = (cx: number, cy: number) => this.sim.lightBlock(pf, cx, cy);
    const pp = this.lerpPos(-1 - p.id, p.x, p.y);
    const lights: Light[] = [
      // before the power is on the rooms are dark: the player's own glow is small and the flashlight does the work
      { x: pp.x, y: pp.y, r: w.power ? 440 : 180, power: w.power ? 0.95 : 0.8, rays: this.lighting.scale >= 0.5 ? 180 : 100 },
      { x: pp.x, y: pp.y, r: w.power ? 640 : 520, a0: p.ang - 0.46, a1: p.ang + 0.46, power: p.downed ? 0.3 : 1, rays: 70 }
    ];
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i]; fl.life -= dt; if (fl.life <= 0) { this.flashes.splice(i, 1); continue; }
      if (fl.f === pf && lights.length < 10) lights.push({ x: fl.x, y: fl.y, r: fl.r, power: fl.power * (fl.life / fl.max), rays: 48 });
    }
    if (this.menu) lights.push({ x: MENU_LAMP.x, y: MENU_LAMP.y, r: 520, power: 1, rays: 120 });
    // room lamps: the nearest floor lamps on this floor light their corner of the room (brighter once the power is on)
    if (!this.menu) {
      const lamps = (this.level.props[pf] || []).filter(q => q.kind === 'lamp' || q.kind === 'chandelier').map(q => ({ q, d: Math.hypot(q.x - pp.x, q.y - pp.y) })).filter(o => o.d < 900).sort((a, b) => a.d - b.d).slice(0, 3);
      for (const { q } of lamps) if (lights.length < 10) lights.push({ x: q.x, y: q.y, r: w.power ? 300 : 120, power: w.power ? 0.75 : 0.3, rays: 64 });
    }
    this.lastLights = lights;
    const darkness = this.menu ? 0.5 : w.special ? 0.86 : w.power ? 0.55 : 0.9, tint = w.special ? '30,8,40' : '4,7,12';
    this.lighting.draw({ x: cam.worldView.x, y: cam.worldView.y, zoom: cam.zoom, w: this.scale.width, h: this.scale.height }, darkness, tint, lights, blocks, C);
    (this.textures.get(this.lightKey) as Phaser.Textures.CanvasTexture).refresh();
  }

  groanNext: Record<string, number> = {};
  /** Client-side, trigger-less sounds: idle groans per zombie type (min..max s apart, nearest zombie of that type)
   *  and the ambience of the room the player is in. */
  soundTick(pp: { x: number; y: number }, pf: number) {
    const w = this.sim.world, now = w.time;
    if (!this.menu && !this.paused && !this.over) {
      for (const t of ['walker', 'brute', 'skitter', 'gremlin'] as const) {
        const slot = 'zombie_groan_' + t;
        let best: Zombie | null = null, bd = 1e9;
        for (const z of w.zombies) { if (z.type !== t || z.f !== pf || z.hp <= 0 || z.dieT > 0) continue; const d = Math.hypot(z.x - pp.x, z.y - pp.y); if (d < bd) { bd = d; best = z; } }
        if (!best) continue;
        const f = AU.slotFreq(slot);
        if (this.groanNext[slot] == null) this.groanNext[slot] = now + f.min * Math.random();
        if (now >= this.groanNext[slot]) { AU.playSlot(slot, best, 0.8); this.groanNext[slot] = now + f.min + Math.random() * Math.max(0, f.max - f.min); }
      }
    }
    let amb: string | null = null;
    if (this.menu) amb = 'ambience_title_room';
    else if (this.init0.mapId === 'keno') {
      const cx = pp.x / C, cy = pp.y / C, rooms = KENO_ROOMS[pf] || [];
      const r = rooms.find(q => cx >= q.r.x0 && cx <= q.r.x1 + 1 && cy >= q.r.y0 && cy <= q.r.y1 + 1);
      if (r) amb = roomSlotId(pf, r.name);
    }
    AU.setAmbience(this.paused || this.over ? null : amb, now);
  }
  /** Above the lighting: the reload ring (local player only) and arrows to the nearest off-screen zombies. */
  drawOverlayUI(me: Player, pp: { x: number; y: number }, pf: number) {
    AU.setListener(pp.x, pp.y);
    this.soundTick(pp, pf);
    const g = this.uig, cam = this.cameras.main, z = cam.zoom; g.clear();
    // reload ring: fills clockwise over the whole reload (Speedy Cola and per-shell reloads included)
    const rt = me.out || me.downed ? 0 : me.reloadT;
    if (rt > this.lastReloadT + 0.02 || (rt > 0 && this.reloadMax <= 0)) this.reloadMax = rt;
    this.lastReloadT = rt;
    if (rt > 0 && this.reloadMax > 0) {
      const frac = Math.max(0, Math.min(1, 1 - rt / this.reloadMax)), r = 22, a0 = -Math.PI / 2;
      g.lineStyle(4 / Math.max(1, z * 0.6), 0x000000, 0.45); g.strokeCircle(pp.x, pp.y, r);
      g.lineStyle(3 / Math.max(1, z * 0.6), 0xffe27a, 0.95); g.beginPath(); g.arc(pp.x, pp.y, r, a0, a0 + frac * Math.PI * 2, false); g.strokePath();
      this.reloadTxt.setVisible(true).setText(rt.toFixed(1)).setPosition(pp.x + r + 4, pp.y - r + 2).setScale(1 / z);
    } else { this.reloadTxt.setVisible(false); if (rt <= 0) this.reloadMax = 0; }
    // off-screen arrows: up to 4, nearest first, fading and shrinking with distance
    this.arrows = [];
    const v = cam.worldView, w = this.sim.world;
    const off = w.zombies.filter(q => q.hp > 0 && q.dieT <= 0 && q.f === pf && (q.x < v.x || q.x > v.right || q.y < v.y || q.y > v.bottom))
      .map(q => ({ q, d: Math.hypot(q.x - pp.x, q.y - pp.y) })).sort((a, b) => a.d - b.d).slice(0, 4);
    const cx = v.centerX, cy = v.centerY, m = 22 / z, hw = v.width / 2 - m, hh = v.height / 2 - m;
    for (const { q, d } of off) {
      const ang = Math.atan2(q.y - cy, q.x - cx), c = Math.cos(ang), s = Math.sin(ang);
      const k = Math.min(Math.abs(c) > 1e-6 ? hw / Math.abs(c) : 1e9, Math.abs(s) > 1e-6 ? hh / Math.abs(s) : 1e9);
      const ax = cx + c * k, ay = cy + s * k;
      const near = Math.max(0, Math.min(1, 1 - (d - Math.max(hw, hh)) / 900));
      const alpha = 0.35 + 0.6 * near, size = (9 + 7 * near) / z;
      g.fillStyle(0xff2a2a, alpha); g.lineStyle(1.5 / z, 0x000000, alpha);
      const p1 = { x: ax + c * size, y: ay + s * size }, p2 = { x: ax - c * size * 0.7 - s * size * 0.8, y: ay - s * size * 0.7 + c * size * 0.8 }, p3 = { x: ax - c * size * 0.7 + s * size * 0.8, y: ay - s * size * 0.7 - c * size * 0.8 };
      g.fillTriangle(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y); g.strokeTriangle(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
      this.arrows.push({ x: ax, y: ay, a: ang, alpha });
    }
    // teammate arrows (online): each in that player's colour, with their name, pinned to the screen edge
    this.mateArrows = [];
    let mi = 0;
    w.players.forEach((pl, i) => {
      if (i === this.me || pl.out || !this.net) return;
      const sameF = pl.f === pf, onScreen = sameF && pl.x >= v.x && pl.x <= v.right && pl.y >= v.y && pl.y <= v.bottom;
      if (onScreen) return;
      const crew = (pl.crew ?? i) % 4, col = CREW_COLORS[crew];
      const ang = Math.atan2(pl.y - cy, pl.x - cx), c = Math.cos(ang), s = Math.sin(ang), mm = 46 / z;
      const k = Math.min(Math.abs(c) > 1e-6 ? (v.width / 2 - mm) / Math.abs(c) : 1e9, Math.abs(s) > 1e-6 ? (v.height / 2 - mm) / Math.abs(s) : 1e9);
      const ax = cx + c * k, ay = cy + s * k, size = 12 / z, a = pl.downed ? 0.6 + 0.4 * Math.sin(w.time * 8) : 0.95;
      g.fillStyle(col, a); g.lineStyle(2 / z, 0x000000, 0.9);
      const p1 = { x: ax + c * size * 1.7, y: ay + s * size * 1.7 }, p2 = { x: ax - s * size * 0.9, y: ay + c * size * 0.9 }, p3 = { x: ax + s * size * 0.9, y: ay - c * size * 0.9 };
      g.fillTriangle(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y); g.strokeTriangle(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
      g.fillStyle(0x0a0d0b, 0.85).fillCircle(ax, ay, size); g.lineStyle(2.5 / z, col, a).strokeCircle(ax, ay, size);
      let t = this.mateTags[mi];
      if (!t) { t = this.add.text(0, 0, '', { fontFamily: 'monospace', fontSize: '11px', color: '#fff', stroke: '#000', strokeThickness: 3 }).setOrigin(0.5, 0.5).setDepth(9.6).setResolution(2); this.mateTags[mi] = t; }
      const label = (pl.name || 'P' + (i + 1)).slice(0, 10) + (pl.downed ? ' DOWN' : '') + (sameF ? '' : pl.f > pf ? ' ↑' : ' ↓');
      t.setVisible(true).setText(label).setColor(pl.downed ? '#ff8080' : CREW_CSS[crew]).setScale(1 / z).setPosition(ax - c * size * 2.6, ay - s * size * 2.6);
      this.mateArrows.push({ x: ax, y: ay, crew, name: pl.name });
      mi++;
    });
    for (let j = mi; j < this.mateTags.length; j++) this.mateTags[j].setVisible(false);
    // power-up arrows: green-gold, with the token's mini icon; separate from (and not counted in) the 4 zombie arrows
    this.powerArrows = [];
    const used = new Set<number>();
    for (const d of w.drops) {
      if (d.f !== pf || (d.x >= v.x && d.x <= v.right && d.y >= v.y && d.y <= v.bottom)) continue;
      used.add(d.id);
      const ang = Math.atan2(d.y - cy, d.x - cx), c = Math.cos(ang), s = Math.sin(ang), mm = 34 / z;
      const k = Math.min(Math.abs(c) > 1e-6 ? (v.width / 2 - mm) / Math.abs(c) : 1e9, Math.abs(s) > 1e-6 ? (v.height / 2 - mm) / Math.abs(s) : 1e9);
      const ax = cx + c * k, ay = cy + s * k, size = 13 / z, pulse = 0.75 + 0.25 * Math.sin(w.time * 5);
      g.fillStyle(0x8cff6a, pulse); g.lineStyle(2 / z, 0x1a3a10, 1);
      const p1 = { x: ax + c * size * 1.9, y: ay + s * size * 1.9 }, p2 = { x: ax + c * size * 0.9 - s * size * 0.8, y: ay + s * size * 0.9 + c * size * 0.8 }, p3 = { x: ax + c * size * 0.9 + s * size * 0.8, y: ay + s * size * 0.9 - c * size * 0.8 };
      g.fillTriangle(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y); g.strokeTriangle(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
      g.fillStyle(0x1a2a14, 0.85).fillCircle(ax, ay, size * 1.05); g.lineStyle(2 / z, 0x8cff6a, pulse).strokeCircle(ax, ay, size * 1.05);
      let ic = this.dropArrowImgs.get(d.id);
      if (!ic) { ic = this.add.image(ax, ay, 'dropmini_' + d.type).setDepth(9.5); this.dropArrowImgs.set(d.id, ic); }
      ic.setVisible(true).setPosition(ax, ay).setDisplaySize(size * 1.8, size * 1.8);
      this.powerArrows.push({ x: ax, y: ay, type: d.type });
    }
    for (const [id, ic] of this.dropArrowImgs) if (!used.has(id)) { if (!w.drops.some(d => d.id === id)) { ic.destroy(); this.dropArrowImgs.delete(id); } else ic.setVisible(false); }
  }
  updateTouchSticks() {
    const show = this.input2.usingTouch && !this.paused && !this.over;
    document.getElementById('touch')!.classList.toggle('hidden', !show);
    if (show && (this.input2 as any).layoutBases) (this.input2 as any).layoutBases();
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
    this.hud.debug(`fps ${this.fps.toFixed(0)}  tick ${w.tick}  hash ${this.lastHash}\nround ${w.round} ${w.roundState}  alive ${w.zombies.length}  spawned ${w.spawned}/${w.toSpawn}\ndirector ${d.phase}  pressure ${d.pressure.toFixed(1)} / ${d.budget.toFixed(1)}\nflankers ${w.zombies.filter(z => z.flank).length}  floor ${w.players[this.me].f}`);
  }
}

export function weaponName(p: Player, guns?: Record<string, { name: string } & any>): string {
  const cat = guns || WEAPONS, ws = p.weapons[p.cur], d = cat[ws.id] || WEAPONS[ws.id];
  return ws.up ? upgradedDef(d).name : d.name;
}
export { POWERS };

function zombieSheetKey(z: Zombie): string {
  if (z.type === 'gremlin') return 'zombie_gremlin';
  if (z.crawling || !z.hasLegs) return 'zombie_crawler';
  if (z.type === 'walker') return (['zombie_walker', 'zombie_walker_b', 'zombie_walker_c'] as const)[Math.abs(z.variant | 0) % 3];
  return 'zombie_' + z.type;
}
