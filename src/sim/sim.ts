/* Groanyard simulation. Pure TypeScript: no Phaser, no DOM, no Math.random, no clock.
   step() advances exactly one fixed tick (1/30 s) from a list of per-player commands.
   Same map + same seed + same commands = same world, bit for bit, on the same JS engine.
   That is what makes replays, tests, and a future server-authoritative co-op mode possible. */
import { CELL as C, D, DT, PERKS, POWERS, POWER_IDS, START_WEAPON, UPGRADED_AMMO_COST, CRATE_SPIN, CRATE_WAIT, UPGRADE_SECONDS, upgradedDef, WeaponDef, perkCost, BOX_NAME, PAP_NAME } from './data';
import { CODE } from './map';
import { Floor, Level, Station, cellAt, cellOf, navAt, navGrid } from './level';
import { rollBox, pickOtherBox, TEDDY_NAME, boxEntries, pickEntry, teddyChance, WAFFE_ID } from './box';
import { INF, NavFloor, NavSource, bestStep, computeNearWall, dijkstra, frontPenalty, makeNav } from './nav';
import { rand, randRange, randInt, pick } from './rng';
import { Cmd, Player, World, Zombie, ZType, WeaponSlot, Bullet, Nade, Mine, SimEvent, SpeedTier } from './types';
import { EGG_HOLD, EGG_NAME, allEggsFound, eggsNeeded } from './egg';
import { FEEL_HOLD, FEEL_NAME, allFeelsFound, feelsNeeded } from './feels';
import { resolveCircle, rayHit } from './collide';
import { GREMLIN_CHANCE, GREMLIN_NAME, GAS_SECONDS, GAS_RADIUS, GAS_DPS } from './power';
import { hasLOS } from './aim';
import { stepVelocity } from './move';
import { INSTANT_ATTACK_CHANCE } from './data';
/** in the air the fuse is not running: it is set to STICKY.fuse the moment the grenade sticks */
const NADE_FLIGHT_FUSE = 30;
import { TRAP_COST, TRAP_PLAYER_DPS, TRAP_SHOCK_T, TRAP_SHOCK_SLOW, inTrap, freshTrap, trapCenter, trapName, trapOn, trapCd, TURRET_RANGE, TURRET_RATE } from './traps';
import { PAP_ROOM_SECONDS, TELE_COOLDOWN, TELE_DELAY, TELE_COST, TELE_NUKE_RANGE, EEROOM_CHANCE, EEROOM_SECONDS, EEROOM_DROP_CHANCE, TELE_LINK_HOLD, TELE_RADIUS, freshTele, nearSpot, teleCooldown } from './tele';
import { rollSpeedTier, lastZombieSprintRound } from './speed';
import { explosiveCrawlerRef, CRAWL_RADIUS } from './gib';
import { NADE, STICKY, CLAY, awardGrenades, nadeExtraDamage, splashScale , CHIMP, BOLT } from './nades';
import { headChance, rollHeadshot } from './headshot';
import { KNIFE, HOWIE, knifeDamage } from './knife';
import { bo1RoundCount, bo1SpawnDelay, bo1SpawnHealth, bo1BoardEarnMax, bo1BoardPays, bo1PenaltyLoss, PENALTY_DOWNED, PENALTY_NO_REVIVE, PENALTY_DIED, BLEEDOUT_SECONDS, RESPAWN_MIN_POINTS, RESPAWN_MIN_FROM_ROUND } from './bo1';
import { buildZones, ZoneMap, activeZones } from './zones';

const BOARDS = D.windows.boards;
/** Top-down cannot aim at body parts, so a non-head bullet hit picks a BO1 hit location by area:
    neck 5%, chest (torso_upper) 30%, abdomen (torso_lower) 25%, arms/legs 40%. Kill bonus follows _zombiemode_score.gsc. */
export type BodySpot = 'head' | 'neck' | 'chest' | 'abdomen' | 'limb';
export function bodySpot(r: number): BodySpot { return r < 0.05 ? 'neck' : r < 0.35 ? 'chest' : r < 0.60 ? 'abdomen' : 'limb'; }
/** Weapon damage multiplier for a hit location (weapon file values; e.g. M1911 head 3.5, chest 1.25, abdomen 1.1, limbs 1.0). */
export function spotMult(def: WeaponDef | null | undefined, spot: BodySpot): number {
  const d = (def || {}) as any;
  if (spot === 'head') return d.head || 1;
  if (spot === 'chest') return d.chest || 1;
  if (spot === 'abdomen') return d.abdomen || 1;
  if (spot === 'neck') return d.neck || 1;
  return 1;
}
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export interface Prompt { kind: string; ref: number; cost: number; text: string; can: boolean; hold: boolean }

/** Dry-fire clicks per trigger pull before the gun goes quiet (Artur, Dec 3 9 PM). */
export const EMPTY_CLICKS = 3;
/** AL: second grenade tap within this many ticks (~0.35 s) = quick throw */
export const QUICK_NADE_TICKS = 11;
/** AU: spawns come from this many nearest reachable windows (by path), failsafe distances (cells of path) */
const SPAWN_NEAREST = 6, FAR_STEPS = 60, STALL_SECS = 6;
export class Sim {
  level: Level; world: World; nav: NavFloor[];
  private navEvery: number;
  constructor(level: Level, world: World) {
    this.level = level; this.world = world; this.nav = makeNav(level); this.zones = buildZones(level);
    const biggest = Math.max(...level.floors.map(F => (F.navCols || F.cols) * (F.navRows || F.rows)));
    this.navEvery = biggest <= 8000 ? 1 : biggest <= 40000 ? 3 : 6;
    this.refreshNav(true);
  }

  // ---------- creation ----------
  static create(level: Level, seed: number, playerCount = 1): Sim {
    const w: World = {
      version: 1, seed: seed | 0, rng: seed | 0, tick: 0, time: 0, mode: 'play',
      round: 0, roundState: 'break', breakT: D.firstBreakSeconds, special: false, toSpawn: 0, spawned: 0, brutesLeft: 0, dropsRound: 0, dropCredit: 0, dropThresh: D.drops.pointsBase, nextDogRound: 0, dogRounds: 0,
      dir: { phase: 'build', phaseT: 0, spawnCd: 0, pressure: 0, budget: 0 },
      players: [], zombies: [], bullets: [], nades: [], mines: [], drops: [],
      doorsOpen: level.doors.map(() => false), boards: level.windows.map(() => BOARDS), winActive: level.windows.map(() => false),
      power: !level.hasPower,
      crate: { station: -1, state: 'idle', t: 0, weapon: '', icon: START_WEAPON, tick: 0, owner: -1, uses: 0, moves: 0, hintF: 0, hintX: 0, hintY: 0 },
      fx: { twice: 0, onetap: 0, firesale: 0 }, nextId: 1, navDirty: true, navT: 0, navKey: '', events: [],
      eggs: level.eggs.map(e => ({ ...e, on: false, hold: 0 })), eggDone: false,
      feels: level.feels.map(e => ({ ...e, on: false, hold: 0 })), feelDone: false, papThreatT: 0,
      traps: level.traps.map(() => freshTrap()), gases: [], lastDrop: '', boxMoved: false,
      tele: freshTele(), inPap: false
    };
    const crates = level.stations.filter(s => s.kind === 'crate');
    if (crates.length) w.crate.station = pick(w, crates).id;
    for (let i = 0; i < Math.max(1, Math.min(4, playerCount)); i++) w.players.push(newPlayer(i, level, i));
    const sim = new Sim(level, w);
    sim.updateReach();
    return sim;
  }

  // ---------- cell rules ----------
  pWalk(F: Floor, i: number): boolean {
    if (i < 0) return false; const k = F.grid[i];
    return k === CODE.walk || k === CODE.stairs || k === CODE.zspawn || k === CODE.pspawn || (k === CODE.door && this.world.doorsOpen[F.doorOf[i]]);
  }
  bulletStop(F: Floor, i: number): boolean {
    if (i < 0) return true; const k = F.grid[i];
    return k === CODE.wall || k === CODE.invis || (k === CODE.door && !this.world.doorsOpen[F.doorOf[i]]);
  }
  /** Light is blocked by walls and closed doors (windows let light through). */
  lightBlock(f: number, cx: number, cy: number): boolean { const F = this.level.floors[f], i = cellAt(F, cx, cy); return i >= 0 && F.grid[i] === CODE.invis ? false : this.bulletStop(F, i); } // AT: Invisiwalls never touch light

  /** Push a circle out of solid geometry (polygons, with a cell-grid fallback). */
  collide(e: { x: number; y: number }, r: number, f: number, solid: (F: Floor, i: number) => boolean) {
    const layer = this.level.collision && this.level.collision[f];
    if (layer && layer.body.length) { resolveCircle(e, r, layer.body, this.world.doorsOpen); return; }
    const F = this.level.floors[f];
    for (let pass = 0; pass < 2; pass++) {
      const x0 = Math.floor((e.x - r) / C), x1 = Math.floor((e.x + r) / C), y0 = Math.floor((e.y - r) / C), y1 = Math.floor((e.y + r) / C);
      for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
        if (!solid(F, cellAt(F, tx, ty))) continue;
        const cx = clamp(e.x, tx * C, tx * C + C), cy = clamp(e.y, ty * C, ty * C + C);
        const dx = e.x - cx, dy = e.y - cy, d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        if (d2 > 1e-4) { const d = Math.sqrt(d2), k = (r - d) / d; e.x += dx * k; e.y += dy * k; }
        else {
          const l = e.x - tx * C, rr = tx * C + C - e.x, u = e.y - ty * C, b = ty * C + C - e.y, m = Math.min(l, rr, u, b);
          if (m === l) e.x = tx * C - r; else if (m === rr) e.x = tx * C + C + r; else if (m === u) e.y = ty * C - r; else e.y = ty * C + C + r;
        }
      }
    }
  }
  private pSolid = (F: Floor, i: number) => !this.pWalk(F, i);

  // ---------- reach: which windows lead into space the players can get to ----------
  updateReach() {
    const lv = this.level, w = this.world;
    const reach = lv.floors.map(F => new Uint8Array(F.cols * F.rows));
    const st: [number, number][] = [];
    // seeds: every player, plus the start spot (so a teleport into a side room does not strand the main map)
    const seeds = [...w.players.map(p => ({ f: p.f, x: p.x, y: p.y })), lv.pspawn];
    for (const p of seeds) { const F = lv.floors[p.f]; if (!F) continue; const i = cellOf(F, p.x, p.y); if (i >= 0 && !reach[p.f][i]) { reach[p.f][i] = 1; st.push([p.f, i]); } }
    while (st.length) {
      const [f, c] = st.pop()!, F = lv.floors[f], cx = c % F.cols, cy = (c - cx) / F.cols;
      if (F.stairOf[c] >= 0) { const s = lv.stairs[F.stairOf[c]], o = s.f === f ? s.to : s.f, FO = lv.floors[o], oi = cellAt(FO, cx, cy); if (oi >= 0 && !reach[o][oi]) { reach[o][oi] = 1; st.push([o, oi]); } }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = cellAt(F, cx + dx, cy + dy); if (ni >= 0 && !reach[f][ni] && this.pWalk(F, ni)) { reach[f][ni] = 1; st.push([f, ni]); } }
    }
    lv.windows.forEach((win, i) => { const F = lv.floors[win.f], j = cellOf(F, win.inX, win.inY); w.winActive[i] = j >= 0 && !!reach[win.f][j]; });
    this.reach = reach; this.pdTick = -99;
  }
  reach: Uint8Array[] = [];
  /** AU: steps (cells) of walking path from the nearest living player, over cells the players can reach (doors + stairs
   *  respected). Rebuilt at most every 10 ticks, and at once after a door / teleport (updateReach clears it). */
  private pdist: Int16Array[] = []; private pdTick = -99;
  pathDist(): Int16Array[] {
    const w = this.world, lv = this.level;
    if (this.pdist.length === lv.floors.length && w.tick - this.pdTick < 10 && w.tick >= this.pdTick) return this.pdist;
    this.pdTick = w.tick;
    const d = lv.floors.map(F => new Int16Array(F.cols * F.rows).fill(-1)), q: [number, number][] = [];
    const living = w.players.filter(p => !p.out && !p.downed), seeds = living.length ? living : w.players.filter(p => !p.out);
    for (const p of seeds) { const F = lv.floors[p.f]; if (!F) continue; const i = cellOf(F, p.x, p.y); if (i >= 0 && d[p.f][i] < 0) { d[p.f][i] = 0; q.push([p.f, i]); } }
    for (let h = 0; h < q.length; h++) {
      const [f, c] = q[h], F = lv.floors[f], cx = c % F.cols, cy = (c - cx) / F.cols, n = d[f][c] + 1;
      if (F.stairOf[c] >= 0) { const s = lv.stairs[F.stairOf[c]], o = s.f === f ? s.to : s.f, oi = cellAt(lv.floors[o], cx, cy); if (oi >= 0 && d[o][oi] < 0) { d[o][oi] = n; q.push([o, oi]); } }
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ni = cellAt(F, cx + dx, cy + dy); if (ni >= 0 && d[f][ni] < 0 && this.pWalk(F, ni)) { d[f][ni] = n; q.push([f, ni]); } }
    }
    return this.pdist = d;
  }
  /** path steps from the nearest living player to a world point (-1 = no open path) */
  pathDistAt(f: number, x: number, y: number): number {
    const F = this.level.floors[f], d = this.pathDist()[f]; if (!F || !d) return -1;
    const cx = Math.floor(x / C), cy = Math.floor(y / C); let best = -1;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = cellAt(F, cx + dx, cy + dy); if (i >= 0 && d[i] >= 0 && (best < 0 || d[i] < best)) best = d[i]; }
    return best;
  }
  zones!: ZoneMap;
  /** BO1 active zones (occupied + adjacent through open doors), refreshed every tick from player positions. */
  zoneAct: Uint8Array = new Uint8Array(0);
  updateZones() {
    const w = this.world;
    this.zoneAct = activeZones(this.zones, this.level, w.players.filter(p => !p.out), w.doorsOpen);
  }
  /** Window usable for spawning: leads into reachable space AND into an active zone. */
  winSpawnable(i: number): boolean {
    if (!this.world.winActive[i]) return false;
    const z = this.zones.winZone[i];
    return z < 0 || !!this.zoneAct[z];
  }
  pointActive(f: number, x: number, y: number): boolean {
    const F = this.level.floors[f], i = F ? cellOf(F, x, y) : -1;
    const z = i >= 0 ? this.zones.of[f][i] : -1;
    return z < 0 || !!this.zoneAct[z];
  }

  // ---------- navigation ----------
  /** Flow fields. A door / floor change or a floor that just got zombies recomputes at once; otherwise ONE field per tick
   *  (round-robin) is rebuilt, and floors with no zombie walking on them are skipped. This replaces recomputing every
   *  field of every floor in one tick, a 12 ms spike every 3rd tick that phones felt as a stutter (see ROADMAP). */
  private navJob = 0; private navHad: boolean[] = [];
  refreshNav(force = false) {
    const w = this.world, lv = this.level;
    const used = lv.floors.map((_, fi) => w.zombies.some(z => z.f === fi && z.state === 'in'));
    const fresh = used.some((u, fi) => u && !this.navHad[fi]);
    this.navHad = used;
    if (force || w.navDirty || fresh) { w.navDirty = false; lv.floors.forEach((_, fi) => { if (used[fi] || force || !this.navSeen[fi]) this.navFloor(fi, 3); }); this.navJob = 0; return; }
    // one job per tick: floor k, field (direct | flank)
    const n = lv.floors.length * 2;
    for (let tries = 0; tries < n; tries++) {
      const j = this.navJob; this.navJob = (this.navJob + 1) % n;
      const fi = j >> 1; if (!used[fi]) continue;
      this.navFloor(fi, (j & 1) ? 2 : 1); return;
    }
  }
  private navSeen: boolean[] = []; private navWallKey: string[] = []; private navPen = new Int16Array(0);
  /** which: 1 = direct, 2 = flank, 3 = both (and the shared near-wall / density layers) */
  private navFloor(fi: number, which: number) {
    const w = this.world, lv = this.level, F = lv.floors[fi];
    const alive = w.players.filter(p => !p.out && !p.downed);
    // AO: a clanging chimp pulls every zombie to it (BO1 monkey); otherwise the players
    const lures = w.nades.filter(n => n.lure).map(n => ({ x: n.x, y: n.y, f: n.f, ang: 0 } as unknown as Player));
    const targets = lures.length ? lures : alive.length ? alive : w.players.filter(p => !p.out);
    const nWalk = (F: Floor) => (i: number) => !!F.navWalk[i] || (F.navDoorOf && F.navDoorOf[i] >= 0 && !!w.doorsOpen[F.navDoorOf[i]]);
    const G = navGrid(F), nf = this.nav[fi], walk = nWalk(F);
    // near-wall costs only change when a door opens
    const dk = w.doorsOpen.map(o => (o ? 1 : 0)).join('');
    if (this.navWallKey[fi] !== dk) { computeNearWall(G, nf, walk); this.navWallKey[fi] = dk; }
    this.navSeen[fi] = true;
    nf.density.fill(0);
    for (const z of w.zombies) if (z.f === fi && z.state === 'in') { const i = navAt(F, z.x, z.y); if (i >= 0 && nf.density[i] < 250) nf.density[i] += z.type === 'brute' ? 3 : 1; }
    const here = targets.filter(p => p.f === fi);
    let sources: number[];
    if (here.length) sources = here.map(p => navAt(F, p.x, p.y));
    else {
      const pf = new Set(targets.map(p => p.f)); sources = [];
      for (const s of lv.stairs) if ((s.f === fi && pf.has(s.to)) || (s.to === fi && pf.has(s.f)))
        for (let y = s.y; y < s.y + s.h; y++) for (let x = s.x; x < s.x + s.w; x++) sources.push(navAt(F, (x + 0.5) * C, (y + 0.5) * C));
    }
    sources = sources.filter(i => i >= 0);
    if (!sources.length) { nf.direct.fill(INF); nf.flank.fill(INF); return; }
    const srcs: NavSource[] = here.map(p => ({ x: p.x, y: p.y, ang: p.ang }));
    // cells that must be settled: every zombie walking here, and the inside of every window zombies can come through
    const need: number[] = [];
    for (const z of w.zombies) if (z.f === fi && z.state === 'in') need.push(navAt(F, z.x, z.y));
    lv.windows.forEach((win, k) => { if (win.f === fi && w.winActive[k]) need.push(navAt(F, win.inX, win.inY)); });
    if (which & 1) dijkstra(G, nf.direct, sources, walk, i => nf.nearWall[i] * 4 + nf.density[i] * 6, need);
    if (which & 2) {
      // the front-of-player penalty only exists within 7 cells of a player: fill it for that box once instead of per edge
      const pen = this.navPen.length >= nf.flank.length ? this.navPen : (this.navPen = new Int16Array(nf.flank.length)); pen.fill(0);
      const cs = G.cell || C, R = Math.ceil(C * 7 / cs) + 1;
      for (const sp of srcs) {
        const cx0 = Math.floor(sp.x / cs), cy0 = Math.floor(sp.y / cs);
        for (let y = Math.max(0, cy0 - R); y <= Math.min(G.rows - 1, cy0 + R); y++) for (let x = Math.max(0, cx0 - R); x <= Math.min(G.cols - 1, cx0 + R); x++) { const i = y * G.cols + x; pen[i] = frontPenalty(G, i, srcs); }
      }
      dijkstra(G, nf.flank, sources, walk, i => nf.nearWall[i] * 4 + nf.density[i] * 20 + pen[i], need);
    }
  }

  // ---------- events and points ----------
  ev(e: SimEvent) { this.world.events.push(e); }
  addPoints(p: Player, n: number) {
    const v = this.world.fx.twice > 0 ? n * 2 : n;
    if (!v) return;
    p.points += v; p.score += v; this.world.dropCredit = (this.world.dropCredit || 0) + v;
    this.ev({ type: 'points', p: p.id, a: v, x: p.x, y: p.y, f: p.f });
  }
  banner(text: string, sub = '', color = '#ffe9c7') { this.ev({ type: 'banner', s: text + '|' + sub + '|' + color }); }

  // ---------- main step ----------
  step(cmds: Cmd[]) {
    const w = this.world; w.events.length = 0;
    if (w.mode !== 'play') return;
    w.tick++; w.time = w.tick * DT;
    for (let i = 0; i < w.players.length; i++) this.updatePlayer(w.players[i], cmds[i] || cmds[0]);
    this.refreshNav();
    this.updateZones();
    this.updateRound();
    this.updateZombies();
    this.rescueStranded();
    this.updateBullets();
    this.updateNades();
    this.updateMines();
    this.updateDrops();
    this.updateCrate();
    this.updateTraps();
    this.updateGas();
    this.updateTele();
    if (w.fx.twice > 0) w.fx.twice = Math.max(0, w.fx.twice - DT);
    if (w.fx.onetap > 0) w.fx.onetap = Math.max(0, w.fx.onetap - DT);
    if (w.fx.firesale > 0) w.fx.firesale = Math.max(0, w.fx.firesale - DT);
    this.checkGameOver();
  }

  // ---------- rounds and the horde director ----------
  /** ai_calculate_health(): see src/sim/bo1.ts. Same for solo and co-op; never capped. */
  zombieHp(r: number) { return bo1SpawnHealth(r); }
  /** round_spawning() + default_max_zombie_func(): zombie_total for a normal (non-dog) round. */
  roundCount(r: number, players = 1) { return bo1RoundCount(r, players); }
  /** zombie_spawn_delay for this round (2.0, x0.95 after each round, floor 0.08). */
  spawnDelay(r: number) { return bo1SpawnDelay(r); }
  isSwarm(r: number) { return r > 0 && r === this.world.nextDogRound; }
  budget(r: number) { const d = D.director; return Math.min(d.budgetMax, d.budgetBase + d.budgetPerRound * r); }
  /** rebuild_barrier_cap_per_round = min(50r, 500); the reward check makes the real cap 40/90/.../490. */
  repairCap(r: number) { return bo1BoardEarnMax(r, D.windows.repairPoints); }

  startRound(r: number) {
    const w = this.world, s = D.specials;
    w.round = r;
    if (!w.nextDogRound) w.nextDogRound = randInt(w, (s.dogFirstMax || 8) - (s.dogFirstMin || 5) + 1) + (s.dogFirstMin || 5);
    w.special = r === w.nextDogRound;
    const n = this.activeCount();
    if (w.special) {
      w.dogRounds++;
      w.nextDogRound = r + randInt(w, (s.dogEveryMax || 6) - (s.dogEveryMin || 4) + 1) + (s.dogEveryMin || 4);
      w.toSpawn = (w.dogRounds <= (s.dogEarlyRounds || 2) ? (s.dogCountEarly || 6) : (s.dogCountLate || 8)) * n;
    } else {
      w.toSpawn = this.roundCount(r, n);
    }
    w.spawned = 0; w.dropsRound = 0; w.dropCredit = 0; w.dropThresh = Math.round((D.drops.pointsBase || 2000) * Math.pow(D.drops.pointsGrowth || 1.14, r - 1));
    for (const p of w.players) { p.repairPts = 0; if (!p.out) { p.nades = awardGrenades(p.nades); if (p.clayOwned) p.claymores = CLAY.ammo; } }
    w.brutesLeft = 0;
    w.roundState = 'active'; w.dir.phase = 'build'; w.dir.phaseT = 0;
    // round_spawning(): the first zombie comes at once, then `wait(zombie_spawn_delay)` after every spawn
    w.dir.spawnCd = 0;
    if (w.special) this.banner('ROUND ' + r, 'Dog round! They come in packs — last one drops Max Ammo.', '#d58cff');
    else this.banner('ROUND ' + r, r === 1 ? 'Hold the room!' : '', '#ff5d4d');
    this.ev({ type: 'round', a: r, s: w.special ? 'swarm' : '' });
  }
  endRound() {
    const w = this.world; w.roundState = 'break'; w.breakT = D.breakSeconds;
    this.respawnSpectators();
    this.banner('Round ' + w.round + ' survived', 'Next round in a few seconds');
    this.ev({ type: 'roundEnd', a: w.round });
  }
  updateRound() {
    const w = this.world, d = D.director, dir = w.dir;
    if (w.roundState === 'break') { w.breakT -= DT; if (w.breakT <= 0) this.startRound(w.round + 1); return; }
    let alive = 0, pressure = 0;
    for (const z of w.zombies) if (z.hp > 0) { alive++; pressure += z.pressure; }
    dir.pressure = pressure;
    // director phases: build up -> hold a peak -> short breather
    let budget = this.budget(w.round);
    dir.phaseT += DT;
    if (dir.phase === 'build' && (pressure >= budget * 0.9 || dir.phaseT >= d.buildSeconds)) { dir.phase = 'peak'; dir.phaseT = 0; }
    else if (dir.phase === 'peak' && dir.phaseT >= d.peakSeconds) { dir.phase = 'relax'; dir.phaseT = 0; this.ev({ type: 'relax' }); }
    else if (dir.phase === 'relax' && dir.phaseT >= d.relaxSeconds) { dir.phase = 'build'; dir.phaseT = 0; }
    if (dir.phase === 'relax') budget *= d.relaxFactor;
    const hurt = w.players.some(p => !p.out && !p.downed && p.hp < p.maxhp * d.mercyHealth);
    if (hurt) budget *= d.mercyFactor;
    if (w.special) budget = d.budgetMax; // swarms are meant to overwhelm
    dir.budget = budget;
    if (w.spawned < w.toSpawn) {
      dir.spawnCd -= DT;
      if (dir.spawnCd <= 0 && alive < d.maxAlive && pressure < budget) {
        const burst = !w.special && rand(w) < d.burstChance ? randInt(w, d.burstSize[1] - d.burstSize[0] + 1) + d.burstSize[0] : 1;
        let made = 0;
        for (let k = 0; k < burst && w.spawned < w.toSpawn && alive + made < d.maxAlive; k++) {
          let type: ZType = 'walker';
          if (w.special) type = 'skitter';
          else if (w.brutesLeft > 0 && (rand(w) < 0.2 || w.toSpawn - w.spawned <= w.brutesLeft)) { type = 'brute'; w.brutesLeft--; }
          else if (w.power && this.level.power.consequence === 'gremlin' && rand(w) < GREMLIN_CHANCE) type = 'gremlin';
          else if (w.power && this.level.power.consequence === 'brute' && rand(w) < 0.15) type = 'brute';
          else if (w.round >= D.specials.lateBruteFrom && rand(w) < D.specials.lateBruteChance) type = 'brute';
          if (this.spawnZombie(type)) { w.spawned++; made++; } else break;
        }
        dir.spawnCd = w.special ? randRange(w, d.swarmGap[0], d.swarmGap[1]) : this.spawnDelay(w.round);
        if (!made) dir.spawnCd = 0.3;
      }
    } else if (alive === 0) this.endRound();
    this.maybeLastZombieSprint();
  }

  /** zombie_speed_up(): rounds 4–9, after spawning finishes, the last standing (has_legs) zombie is forced to a sprint anim. */
  maybeLastZombieSprint() {
    const w = this.world;
    if (w.special || w.spawned < w.toSpawn || !lastZombieSprintRound(w.round)) return;
    const standing = w.zombies.filter(z => z.hp > 0 && z.hasLegs && !z.crawling);
    if (standing.length !== 1) return;
    const z = standing[0];
    if (z.spedUp || z.tier === 'sprint') return;
    z.tier = 'sprint'; z.spedUp = true;
    const S = D.speed as any;
    if (z.speed < S.sprint[0]) z.speed = randRange(w, S.sprint[0], S.sprint[1]);
  }

  /** Pick a window: nearer is likelier, busy windows less likely (spread), flankers prefer windows behind a player. */
  pickWindow(flank: boolean): number {
    const w = this.world, lv = this.level, d = D.director;
    const players = w.players.filter(p => !p.out);
    const busy = new Int32Array(lv.windows.length);
    for (const z of w.zombies) if (z.state !== 'in' && z.win >= 0) busy[z.win]++;
    let total = 0; const weights: number[] = [];
    const zoned = lv.windows.some((_, i) => this.winSpawnable(i));
    // AU: only the nearest SPAWN_NEAREST usable windows by walking path from the nearest living player (stairs + doors count);
    // very close ones (likely on screen) are less likely, so spawns happen just out of sight
    const pdw = lv.windows.map(win => this.pathDistAt(win.f, win.inX, win.inY));
    const okIdx = lv.windows.map((_, i) => i).filter(i => (zoned ? this.winSpawnable(i) : w.winActive[i]) && pdw[i] >= 0).sort((a, b) => pdw[a] - pdw[b]);
    const near = new Set(okIdx.slice(0, SPAWN_NEAREST));
    lv.windows.forEach((win, i) => {
      let wt = 0;
      if ((zoned ? this.winSpawnable(i) : w.winActive[i]) && (near.size === 0 || near.has(i))) {
        let best = 0;
        for (const p of players) {
          const dx = win.cx - p.x, dy = win.cy - p.y, dist = Math.hypot(dx, dy);
          let s = 1 / (1 + dist / (C * 7)) * (win.f === p.f ? 1 : 0.3);
          if (flank) { const dot = (dx * Math.cos(p.ang) + dy * Math.sin(p.ang)) / (dist || 1); s *= 1 + 2.5 * Math.max(0, -dot); }
          best = Math.max(best, s);
        }
        wt = best * Math.pow(d.windowSpreadPenalty, busy[i]) * (pdw[i] >= 0 && pdw[i] < 5 ? 0.25 : 1);
      }
      weights.push(wt); total += wt;
    });
    if (total <= 0) return -1;
    let r = rand(w) * total;
    for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r <= 0 && weights[i] > 0) return i; }
    return weights.findIndex(x => x > 0);
  }

  spawnZombie(type: ZType): Zombie | null {
    const w = this.world, lv = this.level, T = (D.types as any)[type] || D.types.walker, r = w.round;
    const flank = type !== 'brute' && r >= D.director.flankFromRound && rand(w) < D.director.flankChance;
    const wi = this.pickWindow(flank);
    let x: number, y: number, f: number, state: Zombie['state'] = 'out';
    if (wi >= 0) { const win = lv.windows[wi]; x = win.spX; y = win.spY; f = win.f; }
    else {
      // no windows: use spawn zones the zombies can walk from
      const all = lv.zspawns.filter(z => { const F = lv.floors[z.f], i = navAt(F, z.x, z.y); return i >= 0 && this.nav[z.f].direct[i] < INF && !w.players.some(p => p.f === z.f && Math.hypot(p.x - z.x, p.y - z.y) < C * 6); });
      const inZone = all.filter(z => this.pointActive(z.f, z.x, z.y)), ok = inZone.length ? inZone : all;
      if (!ok.length) return null;
      const rk = ok.map(s => ({ s, d: this.pathDistAt(s.f, s.x, s.y) })).filter(e => e.d >= 0).sort((a, b) => a.d - b.d).slice(0, SPAWN_NEAREST).map(e => e.s);
      const z = pick(w, rk.length ? rk : ok); x = z.x; y = z.y; f = z.f; state = 'in';
    }
    let hp = this.zombieHp(r), speed: number;
    if (type === 'skitter') { const s = D.types.skitter as any; hp = Math.max(1, Math.floor(hp * (s.hpMult ?? 0.35))); speed = randRange(w, s.speed[0], s.speed[1]); }
    else if (type === 'gremlin') { const s = (D.types as any).gremlin || { hpMult: 0.45, speed: [55, 75] }; hp = Math.max(1, Math.floor(hp * (s.hpMult ?? 0.45))); speed = Array.isArray(s.speed) ? randRange(w, s.speed[0], s.speed[1]) : (s.speed || 65); }
    else if (type === 'brute') { hp *= D.types.brute.hpMult; speed = D.types.brute.speed; }
    else speed = 46;
    let _tier: SpeedTier = 'walk';
    if (type === 'walker') {
      _tier = rollSpeedTier(r, n => randInt(w, n));
      const S = D.speed as any, band = S[_tier] || S.walk;
      speed = randRange(w, band[0], band[1]);
    } else if (type === 'skitter') _tier = 'sprint';
    else if (type === 'gremlin') _tier = 'walk';
    else _tier = 'walk';
    const crawling = type === 'gremlin';
    const z: Zombie = {
      id: w.nextId++, type, x, y, f, r: T.radius, ang: 0, vx: 0, vy: 0, hp, maxhp: hp, speed, dmg: T.damage, pts: T.points, pressure: T.pressure,
      state, win: wi, tear: T.tearSeconds, tearT: 0, attackT: 0, swipe: 0, hitT: 0, flank, stuckT: 0, jitterT: 0, jx: 0, jy: 0, kx: 0, ky: 0, lastX: x, lastY: y,
      tier: _tier, hasLegs: !crawling, crawling, dieT: 0, variant: type === 'walker' ? randInt(w, 3) : 0, spedUp: false
    };
    w.zombies.push(z);
    this.ev({ type: 'spawn', x, y, f, s: type });
    return z;
  }

  // ---------- stairs ----------
  stairAlong(s: { x: number; y: number; w: number; h: number; dir: string }, x: number, y: number) {
    if (s.dir === 'n') return (s.y + s.h) * C - y;
    if (s.dir === 's') return y - s.y * C;
    if (s.dir === 'e') return x - s.x * C;
    return (s.x + s.w) * C - x;
  }
  stairMid(s: { w: number; h: number; dir: string }) { return (s.dir === 'n' || s.dir === 's' ? s.h : s.w) * C / 2; }
  /** New floor if the point crossed the middle of the stairs it is standing on, else the same floor. */
  stairCross(x: number, y: number, f: number): number {
    const F = this.level.floors[f], i = cellOf(F, x, y);
    if (i < 0 || F.stairOf[i] < 0) return f;
    const s = this.level.stairs[F.stairOf[i]], a = this.stairAlong(s, x, y), m = this.stairMid(s);
    if (f === s.f && a >= m) return s.to;
    if (f === s.to && a < m) return s.f;
    return f;
  }

  // ---------- player ----------
  guns() { return this.level.guns; }
  wdef(ws: WeaponSlot): WeaponDef { const d = this.guns()[ws.id]; return ws.up ? upgradedDef(d) : d; }
  /** The one movement step used by the host AND by client prediction (so they cannot disagree): eased velocity,
   *  shock slowdown, collision, stairs. Returns true when the player changed floor. */
  movePlayer(p: Player, cmd: Cmd): boolean {
    let mx = clamp(cmd.mx, -100, 100) / 100, my = clamp(cmd.my, -100, 100) / 100;
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    if ((p.shockT || 0) > 0) p.shockT = Math.max(0, (p.shockT || 0) - DT);
    const speed = 190 * (this.wdef(p.weapons[p.cur]).move ?? 1) * (cmd.sprint ? 1.18 : 1) * ((p.shockT || 0) > 0 ? TRAP_SHOCK_SLOW : 1);
    [p.vx, p.vy] = stepVelocity(p.vx, p.vy, mx * speed, my * speed, speed, DT);
    p.moving = ml > 0.1;
    const ox = p.x, oy = p.y;
    p.x += p.vx * DT; p.y += p.vy * DT;
    this.collide(p, p.r, p.f, this.pSolid);
    // what the walls actually allowed becomes the velocity, so you do not keep pushing into a wall
    p.vx = (p.x - ox) / DT; p.vy = (p.y - oy) / DT;
    const nf = this.stairCross(p.x, p.y, p.f), changed = nf !== p.f; p.f = nf;
    p.ang = clamp(cmd.aim, -3142, 3142) / 1000;
    return changed;
  }
  /** Client-side prediction for online play: only the movement part of updatePlayer, no rules or events. */
  predictMove(p: Player, cmd: Cmd) {
    if (p.out || p.downed) return;
    this.movePlayer(p, cmd);
  }
  updatePlayer(p: Player, cmd: Cmd) {
    const w = this.world;
    if (p.out) return;
    if (p.inv > 0) p.inv -= DT;
    if (p.downed) { p.vx = 0; p.vy = 0; this.updateDowned(p); p.prevUse = cmd.use; return; }
    // move (shared with client prediction)
    const pf0 = p.f;
    this.movePlayer(p, cmd);
    const nf = p.f;
    if (nf !== pf0) { w.navDirty = true; this.updateReach(); this.ev({ type: 'banner', s: this.level.floors[nf].name + '||#9fd0e8', p: p.id }); this.ev({ type: 'floor', a: nf, p: p.id }); }
    p.ang = clamp(cmd.aim, -3142, 3142) / 1000;
    this.updatePlayerNade(p, cmd);
    // dedicated knife lunge (phone tap-then-swipe). Does not spend a gunshot.
    if (cmd.knife && !p.nadeArmed) this.tryKnife(p, true);
    // weapon (cooking or aiming a live pin suppresses gunfire)
    const cooking = !!p.nadeArmed;
    const ws = p.weapons[p.cur], d = this.wdef(ws);
    if (p.fireCd > 0) p.fireCd -= DT;
    if (p.firedT > 0) p.firedT -= DT;
    if (ws.upT > 0) { ws.upT -= DT; if (ws.upT <= 0) this.finishUpgrade(p, ws); }
    if (p.reloadT > 0) { p.reloadT -= DT; if (p.reloadT <= 0) { const need = d.mag - ws.mag, take = Math.min(need, ws.res); ws.mag += take; ws.res -= take; this.ev({ type: 'reloaded', p: p.id }); } }
    if (cmd.reload) { p.clickReload = false; this.startReload(p); }
    if (p.clickReload && p.fireCd <= 0 && p.reloadT <= 0) { p.clickReload = false; if (ws.mag <= 0 && ws.res > 0) this.startReload(p); }
    if (cmd.swap && p.weapons.length > 1 && ws.upT <= 0) { p.cur = (p.cur + 1) % p.weapons.length; p.reloadT = 0; p.fireCd = 0.25; this.ev({ type: 'swap', p: p.id }); }
    const cw = p.weapons[p.cur], cd = this.wdef(cw);
    const edge = !!cmd.fire && !p.prevFire;
    const mode = cd.mode || 'auto';
    let want = false;
    if (mode === 'semi') want = !!cmd.fire; // rate-limited by fireCd; auto-shoot holds fire
    else if (mode === 'burst') {
      if (p.burstLeft > 0) want = true;
      else if (edge) { p.burstLeft = Math.max(1, cd.burst || 3); want = true; }
    } else want = !!cmd.fire;
    if (!cmd.fire && mode !== 'burst') p.burstLeft = 0;
    const knifed = !cooking && want && edge && p.reloadT <= 0 && cw.upT <= 0 && this.tryKnife(p);
    if (!cooking && !knifed && want && p.fireCd <= 0 && p.reloadT <= 0 && cw.upT <= 0) {
      if (cw.mag > 0) {
        this.fire(p, cw, cd); p.fireCd = 1 / (cd.rate * (p.perks.rapidpulse ? 1.3 : 1));
        if (mode === 'burst' && p.burstLeft > 0) p.burstLeft--;
        // BO-style: the last round does not auto-reload; the next pull clicks the hammer, then the reload starts
      }
      else {
        // the dry click plays at most 3 times per trigger pull (auto-fire on an empty gun would click forever)
        if ((p.emptyN || 0) < EMPTY_CLICKS) { this.ev({ type: 'empty', p: p.id, s: cw.id, x: p.x, y: p.y, f: p.f }); p.emptyN = (p.emptyN || 0) + 1; }
        p.fireCd = cw.res > 0 ? 0.18 : 0.4; p.burstLeft = 0;
        if (cw.res > 0) p.clickReload = true;
      }
    }
    if (!cmd.fire || cw.mag > 0) p.emptyN = 0; // trigger released (or ammo back): the clicks re-arm
    p.prevFire = cmd.fire;
    // regen
    if (w.time - p.lastHurt > D.player.regenDelay && p.hp < p.maxhp) p.hp = Math.min(p.maxhp, p.hp + D.player.regenPerSecond * DT);
    // use: press buys, hold rebuilds / revives
    const pressed = cmd.use && !p.prevUse;
    const pr = this.prompt(p);
    if (pr && pr.hold && cmd.use) this.holdAction(p, pr);
    else { p.repT = 0; for (const e of w.eggs) if (!e.on) e.hold = 0; for (const e of w.feels) if (!e.on) e.hold = 0; }
    if (pr && !pr.hold && pressed) this.doAction(p, pr);
    p.prevUse = cmd.use;
    // pick up drops
    for (let i = w.drops.length - 1; i >= 0; i--) { const dr = w.drops[i]; if (dr.f === p.f && Math.hypot(dr.x - p.x, dr.y - p.y) < 30) { w.drops.splice(i, 1); this.applyPower(p, dr.type, dr.x, dr.y); } }
  }
  /** Knifing a window: the hit goes through the boards to every zombie tearing at that window. */
  knifeWindow(p: Player, range: number, howieDmg: number, cd: number): boolean {
    const w = this.world, lv = this.level;
    let best: typeof lv.windows[0] | null = null, bd = 1e9;
    for (const win of lv.windows) {
      if (win.f !== p.f) continue;
      const dx = win.cx - p.x, dy = win.cy - p.y, d = Math.hypot(dx, dy);
      if (d > range + C * 0.8) continue;
      if (d > 12 && (dx * Math.cos(p.ang) + dy * Math.sin(p.ang)) / d < 0.2) continue; // roughly facing it
      if (d < bd) { bd = d; best = win; }
    }
    if (!best) return false;
    const attackers = w.zombies.filter(z => z.win === best!.id && z.hp > 0 && z.f === best!.f && (z.state === 'tear' || Math.hypot(z.x - best!.cx, z.y - best!.cy) < C * 1.3));
    if (!attackers.length) return false;
    p.fireCd = cd; p.firedT = 0.12;
    for (const z of attackers) {
      const nx = z.x - p.x, ny = z.y - p.y, L = Math.hypot(nx, ny) || 1;
      this.damageZombie(z, howieDmg || knifeDamage(z.maxhp, w.round), p.id, nx / L, ny / L, 'knife');
    }
    this.ev({ type: 'knife', x: best.cx, y: best.cy, f: p.f, p: p.id, s: howieDmg ? 'howie' : 'knife' });
    return true;
  }
  /** AK: knifing cancels a reload (the reload restarts from scratch later, like BO1) */
  tryKnife(p: Player, lunge = false): boolean {
    const was = p.reloadT > 0, ok = this.knifeSwing(p, lunge);
    if (ok && was) { p.reloadT = 0; this.ev({ type: 'reload', p: p.id, s: 'cancel' } as any); }
    return ok;
  }
  knifeSwing(p: Player, lunge = false): boolean {
    const w = this.world;
    const howie = !!p.howie;
    const range = howie ? (lunge ? HOWIE.lungeRange : HOWIE.range) : (lunge ? KNIFE.lungeRange : KNIFE.range);
    const dmg = howie ? HOWIE.damage : KNIFE.damage;
    const cd = howie ? HOWIE.cooldown : KNIFE.cooldown;
    const assist = Math.cos((KNIFE.assistDeg * Math.PI) / 180);
    let best: Zombie | null = null, bd = range, bestDot = -1;
    for (const z of w.zombies) {
      if (z.f !== p.f || z.hp <= 0) continue;
      const dx = z.x - p.x, dy = z.y - p.y, d = Math.hypot(dx, dy) - z.r;
      if (d > range || d < -z.r) continue;
      const L = Math.hypot(dx, dy) || 1;
      const dot = (dx * Math.cos(p.ang) + dy * Math.sin(p.ang)) / L;
      if (lunge && dot < assist && d > 16) continue;
      const score = d - (lunge ? dot * 8 : 0);
      if (!best || score < bd || (lunge && dot > bestDot && score <= bd + 8)) { bd = score; best = z; bestDot = dot; }
    }
    // only a deliberate knife (knife button, tap-swipe lunge) hits through a window; firing at the window still shoots
    if (!best && lunge && this.knifeWindow(p, range, howie ? dmg : 0, cd)) return true;
    if (!best) {
      if (lunge) {
        // swing at air in the aim direction so the gesture still feels like a lunge
        const k = howie ? HOWIE.lunge : KNIFE.lunge;
        p.x += Math.cos(p.ang) * k; p.y += Math.sin(p.ang) * k;
        this.collide(p, p.r, p.f, this.pSolid);
        p.fireCd = cd; p.firedT = 0.12;
        this.ev({ type: 'knife', x: p.x, y: p.y, f: p.f, p: p.id, s: 'miss' });
      }
      return false;
    }
    p.fireCd = cd; p.firedT = 0.12;
    const nx = (best.x - p.x) || 1, ny = (best.y - p.y) || 0, L = Math.hypot(nx, ny) || 1;
    if (lunge) {
      const k = howie ? HOWIE.lunge : KNIFE.lunge;
      p.x += (nx / L) * k; p.y += (ny / L) * k;
      this.collide(p, p.r, p.f, this.pSolid);
      p.ang = Math.atan2(ny, nx);
    }
    this.damageZombie(best, knifeDamage(best.maxhp, w.round, howie), p.id, nx / L, ny / L, 'knife');
    this.ev({ type: 'knife', x: best.x, y: best.y, f: p.f, p: p.id, s: howie ? 'howie' : 'knife' });
    return true;
  }
  startReload(p: Player) {
    const ws = p.weapons[p.cur], d = this.wdef(ws);
    if (p.reloadT > 0 || ws.mag >= d.mag || ws.res <= 0 || ws.upT > 0) return;
    let t: number;
    if (d.reloadPerShell) {
      const need = d.mag - ws.mag;
      const group = Math.max(1, d.reloadShells || 1);
      t = d.reloadPerShell * Math.ceil(need / group);
    } else {
      t = (ws.mag <= 0 && d.reloadEmpty != null) ? d.reloadEmpty : d.reload;
    }
    p.reloadT = t * (p.perks.quickhands ? 0.5 : 1);
    this.ev({ type: 'reload', s: ws.id, p: p.id });
  }
  fire(p: Player, ws: WeaponSlot, d: WeaponDef) {
    const w = this.world; ws.mag--; p.firedT = 0.06;
    const n = d.pellets || 1;
    const mx = p.x + Math.cos(p.ang) * (p.r + 8), my = p.y + Math.sin(p.ang) * (p.r + 8);
    for (let k = 0; k < n; k++) {
      const a = p.ang + randRange(w, -d.spread, d.spread);
      const b: Bullet = { id: w.nextId++, owner: p.id, x: p.x + Math.cos(p.ang) * 6, y: p.y + Math.sin(p.ang) * 6, f: p.f, vx: Math.cos(a) * d.speed, vy: Math.sin(a) * d.speed, dmg: d.dmg, pierce: d.pierce, splash: d.splash || 0, life: d.life || 0.8, hits: [], up: ws.up, bolt: ws.id === 'crossbow' || undefined };
      w.bullets.push(b);
    }
    this.ev({ type: 'shot', x: mx, y: my, f: p.f, a: p.ang, s: ws.id, p: p.id });
    if (d.knockback) {
      for (const z of w.zombies) {
        if (z.f !== p.f || z.hp <= 0 || z.state === 'out') continue;
        const dx = z.x - p.x, dy = z.y - p.y, dist = Math.hypot(dx, dy); if (dist < 8 || dist > 280) continue;
        const dot = (dx * Math.cos(p.ang) + dy * Math.sin(p.ang)) / dist; if (dot < 0.55) continue;
        const k = d.knockback * (1 - dist / 280);
        z.x += Math.cos(p.ang) * k * 0.15; z.y += Math.sin(p.ang) * k * 0.15;
        z.hp -= d.dmg * 0.5; if (z.hp <= 0) this.killZombie(z, p);
      }
    }
  }
  hurtPlayer(p: Player, dmg: number, fromX: number, fromY: number) {
    const w = this.world;
    if (p.downed || p.inv > 0 || p.out) return;
    const spam = w.time - p.lastHurt < 0.25;
    p.hp -= dmg; p.lastHurt = w.time;
    if (!spam) {
      this.ev({ type: 'hurt', x: p.x, y: p.y, f: p.f, a: dmg, p: p.id });
      const dx = p.x - fromX, dy = p.y - fromY, dl = Math.hypot(dx, dy) || 1;
      p.x += dx / dl * 6; p.y += dy / dl * 6; this.collide(p, p.r, p.f, this.pSolid);
    }
    if (p.hp <= 0) this.downPlayer(p);
  }
  downPlayer(p: Player) {
    p.hp = 0; p.downed = true; p.reloadT = 0;
    const tax = bo1PenaltyLoss(p.points, ((D as any).points && (D as any).points.downTax) || PENALTY_DOWNED);
    if (tax > 0) { p.points -= tax; (p as any).downTax = tax; }
    else (p as any).downTax = 0;
    if (p.perks.secondwind) { delete p.perks.secondwind; p.selfRevive = true; p.downT = D.player.reviveSeconds; this.banner('DOWN!', 'Second Wind is getting you back up...', '#6fdc7a'); }
    else { p.selfRevive = false; p.bleedT = BLEEDOUT_SECONDS; this.banner('DOWN!', this.world.players.length > 1 ? 'A teammate can pick you up' : '', '#ff5d4d'); }
    this.ev({ type: 'down', p: p.id, x: p.x, y: p.y, f: p.f, a: tax });
  }
  updateDowned(p: Player) {
    if (p.selfRevive) { p.downT -= DT; if (p.downT <= 0) this.revive(p); return; }
    p.bleedT -= DT;
    if (p.bleedT <= 0) this.bleedOut(p);
  }
  /** Bled out: player_died_penalty() takes 10% from every other living player (round_up_to_ten); the dead player loses
      penalty_died (25%, table value). In co-op they come back at the end of the round (spectators_respawn). */
  bleedOut(p: Player) {
    const w = this.world;
    p.out = true; p.downed = false; p.reviveT = 0; (p as any).downTax = 0;
    p.points -= bo1PenaltyLoss(p.points, PENALTY_DIED);
    for (const o of w.players) if (o !== p && !o.out) o.points -= bo1PenaltyLoss(o.points, PENALTY_NO_REVIVE);
    this.ev({ type: 'bledout', p: p.id });
  }
  /** spectators_respawn(): out players come back near a teammate with the starting pistol, no perks; after round 6
      anyone below 1500 points is raised to 1500. */
  /** Players someone is actually controlling (online drop-in / saved games can hold absent ones). */
  activeCount() { return Math.max(1, this.world.players.filter(p => !p.gone).length); }
  /** Late joiners after round 5 get the Commando on top of the starting pistol (Dec 3, Artur). */
  static LATE_GUN = 'commando';
  static LATE_FROM_ROUND = 6;
  private freshLoadout(p: Player) {
    const w = this.world, lv = this.level, d = lv.guns[START_WEAPON] || Object.values(lv.guns)[0];
    p.weapons = [{ id: START_WEAPON, up: false, mag: d.mag, res: (d as any).startReserve ?? d.reserve, upT: 0 }]; p.cur = 0;
    const late = lv.guns[Sim.LATE_GUN];
    if (w.round >= Sim.LATE_FROM_ROUND && late) { p.weapons.push({ id: Sim.LATE_GUN, up: false, mag: late.mag, res: late.reserve, upT: 0 }); p.cur = 1; }
    p.perks = {}; p.hp = p.maxhp = D.player.hp; p.nades = 0; p.claymores = 0; p.clayOwned = false; p.howie = false; p.nadeKind = undefined;
    p.points = Math.max(D.player.startPoints, w.round >= RESPAWN_MIN_FROM_ROUND ? RESPAWN_MIN_POINTS : 0); p.score = 0; p.kills = 0;
  }
  private placeNearMate(p: Player) {
    const w = this.world, lv = this.level, mate = w.players.find(q => q !== p && !q.out && !q.downed) || w.players.find(q => q !== p && !q.out);
    if (mate) { p.x = mate.x; p.y = mate.y; p.f = mate.f; } else { p.x = lv.pspawn.x; p.y = lv.pspawn.y; p.f = lv.pspawn.f; }
    p.vx = 0; p.vy = 0; p.out = false; p.downed = false; p.selfRevive = false; p.bleedT = 0; p.reviveBy = -1; p.reviveT = 0; p.reloadT = 0;
    p.inv = D.player.reviveInvuln; p.lastHurt = w.time; p.gone = false;
  }
  /** Drop-in: a new player joins a running game (fresh loadout; Commando after round 5). Returns the index, or -1 when full. */
  addPlayer(name: string, crew: number): number {
    const w = this.world, id = w.players.length; if (id >= 4) return -1;
    const p = newPlayer(id, this.level, id); p.name = name; p.crew = crew;
    w.players.push(p);
    this.freshLoadout(p); this.placeNearMate(p);
    this.ev({ type: 'revive', p: p.id, x: p.x, y: p.y, f: p.f });
    this.updateReach();
    return id;
  }
  /** Drop-in: someone takes over an absent player. keep = their saved loadout and points; otherwise a fresh start. */
  takeOver(i: number, name: string, crew: number, keep: boolean): boolean {
    const p = this.world.players[i]; if (!p || !p.gone) return false;
    p.name = name; p.crew = crew;
    if (!keep) this.freshLoadout(p);
    else { p.hp = p.maxhp; for (const ws of p.weapons) { const d = this.level.guns[ws.id]; if (d && ws.mag <= 0 && ws.res <= 0) ws.res = d.mag; } }
    this.placeNearMate(p);
    this.ev({ type: 'revive', p: p.id, x: p.x, y: p.y, f: p.f });
    this.updateReach();
    return true;
  }
  /** Online: this player's person left (or was absent when the game was saved). */
  setGone(i: number) {
    const p = this.world.players[i]; if (!p) return;
    p.gone = true; p.out = true; p.downed = false; p.reviveBy = -1; p.reviveT = 0;
    this.updateReach();
  }
  respawnSpectators() {
    const w = this.world, lv = this.level;
    if (w.players.length < 2) return;
    const mate = w.players.find(q => !q.out && !q.downed) || w.players.find(q => !q.out);
    for (const p of w.players) {
      if (!p.out || p.gone) continue;
      const d = lv.guns[START_WEAPON] || Object.values(lv.guns)[0];
      p.out = false; p.downed = false; p.selfRevive = false; p.bleedT = 0; p.reviveBy = -1; p.reviveT = 0;
      p.perks = {}; p.hp = p.maxhp = D.player.hp; p.inv = D.player.reviveInvuln; p.lastHurt = w.time;
      p.weapons = [{ id: START_WEAPON, up: false, mag: d.mag, res: (d as any).startReserve ?? d.reserve, upT: 0 }]; p.cur = 0; p.reloadT = 0;
      if (mate) { p.x = mate.x; p.y = mate.y; p.f = mate.f; } else { p.x = lv.pspawn.x; p.y = lv.pspawn.y; p.f = lv.pspawn.f; }
      p.vx = 0; p.vy = 0;
      if (w.round + 1 >= RESPAWN_MIN_FROM_ROUND && p.points < RESPAWN_MIN_POINTS) p.points = RESPAWN_MIN_POINTS;
      this.ev({ type: 'revive', p: p.id, x: p.x, y: p.y, f: p.f });
    }
    this.updateReach();
  }
  revive(p: Player, by: Player | null = null) {
    const tax = (p as any).downTax || 0;
    p.downed = false; p.selfRevive = false; p.hp = p.maxhp; p.inv = D.player.reviveInvuln; p.lastHurt = this.world.time; p.reviveT = 0;
    (p as any).downTax = 0;
    if (by && tax > 0) this.addPoints(by, tax);
    this.ev({ type: 'revive', p: p.id, x: p.x, y: p.y, f: p.f });
  }
  checkGameOver() {
    const w = this.world;
    const standing = w.players.some(p => !p.out && (!p.downed || p.selfRevive));
    if (!standing) { w.mode = 'over'; this.ev({ type: 'gameover', a: w.round }); }
  }

  // ---------- prompts and buying ----------
  prompt(p: Player): Prompt | null {
    const w = this.world, lv = this.level;
    let best: Prompt | null = null, bd = 1e9;
    const offer = (d: number, max: number, pr: Prompt) => { if (d < max && d < bd) { bd = d; best = pr; } };
    for (const s of lv.stations) {
      if (s.f !== p.f) continue;
      if (s.kind === 'crate' && s.id !== w.crate.station && !(w.fx.firesale > 0)) continue;
      const R = 60 * Math.max(1, s.sw || 1, s.sh || 1), d = Math.hypot(s.x - p.x, s.y - p.y); if (d >= R) continue; // AS: bigger machines reach further
      offer(d, R, this.stationPrompt(p, s));
    }
    for (const dr of lv.doors) {
      if (dr.f !== p.f || w.doorsOpen[dr.id]) continue;
      const d = Math.hypot(dr.cx - p.x, dr.cy - p.y) - 10;
      if (dr.power && !w.power) offer(d, 70, { kind: 'door', ref: dr.id, cost: 0, text: dr.name + ' opens when the power is on', can: false, hold: false });
      else offer(d, 70, { kind: 'door', ref: dr.id, cost: dr.cost, text: 'Open ' + dr.name, can: true, hold: false });
    }
    for (let i = 0; i < lv.traps.length; i++) {
      const tr = lv.traps[i]; if (tr.f !== p.f) continue;
      const c = trapCenter(tr), d = Math.hypot(c.x - p.x, c.y - p.y);
      offer(d, 64, this.trapPrompt(p, i));
    }
    this.offerTele(p, offer);
    for (const win of lv.windows) {
      if (win.f !== p.f || w.boards[win.id] >= BOARDS || !w.winActive[win.id]) continue;
      // AB: a merged (wide) window can be rebuilt from anywhere along its inside edge
      const h = win.half || 0, hz = win.dir[1] !== 0, t = Math.max(-h, Math.min(h, hz ? p.x - win.inX : p.y - win.inY));
      const d = Math.hypot(win.inX + (hz ? t : 0) - p.x, win.inY + (hz ? 0 : t) - p.y);
      offer(d, 56, { kind: 'window', ref: win.id, cost: 0, text: 'Hold to rebuild the window', can: true, hold: true });
    }
    for (const o of w.players) {
      if (o === p || !o.downed || o.selfRevive || o.out || o.f !== p.f) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y);
      offer(d - 20, 50, { kind: 'revive', ref: o.id, cost: 0, text: 'Hold to pick up ' + o.name, can: true, hold: true });
    }
    for (const e of w.eggs) {
      if (e.f !== p.f || e.on) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      const name = this.level.egg?.name || EGG_NAME;
      const got = w.eggs.filter(q => q.on).length, need = eggsNeeded(this.level.egg, w.eggs.length);
      offer(d, 48, { kind: 'egg', ref: e.id, cost: 0, text: 'Hold USE — ' + name + ' (' + got + '/' + need + ')', can: true, hold: true });
    }
    for (const e of w.feels) {
      if (e.f !== p.f || e.on) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      const name = this.level.feel?.name || FEEL_NAME;
      const got = w.feels.filter(q => q.on).length, need = feelsNeeded(this.level.feel, w.feels.length);
      offer(d, 48, { kind: 'feel', ref: e.id, cost: 0, text: 'Hold USE — ' + name + ' (' + got + '/' + need + ')', can: true, hold: true });
    }
    return best;
  }
  stationPrompt(p: Player, s: Station): Prompt {
    const w = this.world, pr: Prompt = { kind: s.kind, ref: s.id, cost: 0, text: '', can: true, hold: false };
    const needPower = s.power && !w.power;
    if (s.kind === 'gun') {
      const W = this.guns()[s.ref], have = p.weapons.find(x => x.id === s.ref);
      if (have) { pr.cost = have.up ? UPGRADED_AMMO_COST : s.ammo; pr.text = 'Ammo for ' + (have.up ? upgradedDef(W).name : W.name); }
      else { pr.cost = s.cost; pr.text = 'Buy ' + W.name; }
    } else if (s.kind === 'perk') {
      const P = PERKS[s.ref];
      if (p.perks[s.ref]) { pr.text = 'You have ' + P.name; pr.can = false; }
      else if (needPower) { pr.text = P.name + ' needs the power on'; pr.can = false; }
      else { pr.cost = perkCost(s.ref, this.activeCount()); pr.text = 'Drink ' + P.name + ' (' + P.desc + ')'; }
    } else if (s.kind === 'power') {
      if (w.power) { pr.text = 'The power is on'; pr.can = false; } else { pr.cost = s.cost; pr.text = 'Turn the power on'; }
    } else if (s.kind === 'crate') {
      const c = w.crate;
      if (c.state === 'idle') {
        pr.cost = w.fx.firesale > 0 ? 10 : this.level.box.cost;
        pr.text = w.fx.firesale > 0 ? 'Fire Sale! ' + BOX_NAME + ' for 10' : BOX_NAME + ': random weapon';
      }
      else if (c.state === 'spin') { pr.text = BOX_NAME + ' is spinning...'; pr.can = false; }
      else if (c.owner !== p.id) { pr.text = 'Not your ' + BOX_NAME + ' pick'; pr.can = false; }
      else pr.text = c.weapon === 'teddy' ? 'The teddy bear ran off with the box!' : 'Take the ' + (c.weapon === CHIMP.id ? CHIMP.name + 's' : this.guns()[c.weapon]?.name || c.weapon);
    } else if (s.kind === 'bench') {
      const ws = p.weapons[p.cur];
      if (needPower) { pr.text = 'The ' + PAP_NAME + ' needs the power on'; pr.can = false; }
      else if (ws.upT > 0) { pr.text = 'Packing a lunch...'; pr.can = false; }
      else if (ws.up) { pr.text = 'Already overclocked'; pr.can = false; }
      else { pr.cost = s.cost; pr.text = PAP_NAME + ' your ' + (this.guns()[ws.id]?.name || ws.id); }
    } else if (s.kind === 'nade') {
      if (p.nades >= NADE.max) { pr.text = STICKY.name + ' satchel is full'; pr.can = false; }
      else { pr.cost = s.cost; pr.text = 'Buy ' + STICKY.name + ' (fill to ' + STICKY.max + ')'; }
    } else if (s.kind === 'clay') {
      if (p.clayOwned) { pr.text = 'You have ' + CLAY.name + 's'; pr.can = false; }
      else { pr.cost = s.cost || CLAY.cost; pr.text = 'Buy ' + CLAY.name + 's (2, refill each round)'; }
    } else if (s.kind === 'howie') {
      if (p.howie) { pr.text = 'You have the ' + HOWIE.name; pr.can = false; }
      else { pr.cost = s.cost || HOWIE.cost; pr.text = 'Buy the ' + HOWIE.name + ' (heavier melee)'; }
    }
    return pr;
  }
  pay(p: Player, cost: number): boolean { if (p.points < cost) { this.ev({ type: 'deny', p: p.id }); return false; } p.points -= cost; this.ev({ type: 'buy', p: p.id, a: cost }); return true; }
  giveWeapon(p: Player, id: string) {
    const d = this.guns()[id]; if (!d) return;
    const slot: WeaponSlot = { id, up: false, mag: d.mag, res: d.reserve, upT: 0 };
    if (p.weapons.length < 2) { p.weapons.push(slot); p.cur = p.weapons.length - 1; }
    else p.weapons[p.cur] = slot;
    p.reloadT = 0;
  }
  doAction(p: Player, pr: Prompt) {
    const w = this.world, lv = this.level;
    if (!pr.can) { this.ev({ type: 'deny', p: p.id }); return; }
    if (pr.kind === 'door') {
      if (!this.pay(p, pr.cost)) return;
      w.doorsOpen[pr.ref] = true; w.navDirty = true; this.updateReach();
      const dr = lv.doors[pr.ref]; this.ev({ type: 'door', x: dr.cx, y: dr.cy, f: dr.f, a: dr.id });
    } else if (pr.kind === 'gun') {
      const s = lv.stations[pr.ref], have = p.weapons.find(x => x.id === s.ref);
      if (s.ref === WAFFE_ID) { this.ev({ type: 'deny', p: p.id }); return; } // box-only, never a wall buy
      if (!this.pay(p, pr.cost)) return;
      if (have) { const d = this.wdef(have); have.mag = d.mag; have.res = d.reserve; } else this.giveWeapon(p, s.ref);
      this.ev({ type: 'wallbuy', s: s.ref, x: s.x, y: s.y, f: s.f, p: p.id });
    } else if (pr.kind === 'perk') {
      const s = lv.stations[pr.ref]; if (!this.pay(p, pr.cost)) return;
      p.perks[s.ref] = 1;
      if (s.ref === 'ironhide') { p.maxhp = D.player.ironHideHp; p.hp = p.maxhp; }
      this.ev({ type: 'perk', s: s.ref, p: p.id, x: s.x, y: s.y, f: s.f });
    } else if (pr.kind === 'power') {
      if (!this.pay(p, pr.cost)) return;
      this.turnPowerOn();
    } else if (pr.kind === 'crate') {
      const c = w.crate;
      if (c.state === 'idle') { if (!this.pay(p, pr.cost)) return; if (w.fx.firesale > 0) c.station = pr.ref; c.state = 'spin'; c.t = CRATE_SPIN; c.tick = 0; c.owner = p.id; c.uses++; this.ev({ type: 'crate', s: 'spin' }); }
      else if (c.state === 'ready' && c.owner === p.id) { if (c.weapon === CHIMP.id) p.chimps = CHIMP.per; else this.giveWeapon(p, c.weapon); c.state = 'idle'; c.owner = -1; this.ev({ type: 'crate', s: 'take' }); }
    } else if (pr.kind === 'bench') {
      const ws = p.weapons[p.cur]; if (!this.pay(p, pr.cost)) return;
      ws.upT = UPGRADE_SECONDS; p.reloadT = 0; { const bs = lv.stations[pr.ref]; this.ev({ type: 'bench', s: ws.id, p: p.id, x: bs?.x, y: bs?.y, f: bs?.f }); }
    } else if (pr.kind === 'trap') {
      if (!this.pay(p, pr.cost)) return;
      const st = w.traps[pr.ref]; if (!st) return;
      const tr = lv.traps[pr.ref], c = trapCenter(tr);
      st.on = true; st.t = trapOn(tr.kind); st.cd = 0; st.hit = 0; st.fire = 0;
      this.ev({ type: 'trap', s: 'start', x: c.x, y: c.y, f: tr.f, p: pr.ref });
    } else if (pr.kind === 'tele') {
      this.useTele(p, pr);
    } else if (pr.kind === 'nade') {
      if (!this.pay(p, pr.cost)) return;
      p.nades = NADE.max;
      this.ev({ type: 'buy', p: p.id, s: 'nade' });
    } else if (pr.kind === 'clay') {
      if (!this.pay(p, pr.cost)) return;
      p.clayOwned = true; p.claymores = CLAY.ammo;
      this.ev({ type: 'buy', p: p.id, s: 'clay' });
    } else if (pr.kind === 'howie') {
      if (!this.pay(p, pr.cost)) return;
      p.howie = true;
      this.ev({ type: 'buy', p: p.id, s: 'howie' });
    }
  }
  holdAction(p: Player, pr: Prompt) {
    const w = this.world;
    if (pr.kind === 'window') {
      p.repT += DT;
      if (p.repT >= D.windows.repairSeconds) {
        p.repT = 0;
        if (w.boards[pr.ref] < BOARDS) {
          w.boards[pr.ref]++;
          const [nr, pays] = bo1BoardPays(p.repairPts, w.round || 1, D.windows.repairPoints); p.repairPts = nr; if (pays) this.addPoints(p, D.windows.repairPoints);
          const win = this.level.windows[pr.ref]; this.ev({ type: 'board', x: win.cx, y: win.cy, f: win.f, a: pr.ref });
        }
      }
    } else if (pr.kind === 'revive') {
      const o = w.players.find(x => x.id === pr.ref); if (!o) return;
      o.reviveT += DT; o.reviveBy = p.id;
      if (o.reviveT >= (D.player.reviveSeconds || 3)) this.revive(o, p);
    } else if (pr.kind === 'egg') {
      const e = w.eggs.find(q => q.id === pr.ref); if (!e || e.on) return;
      e.hold += DT;
      if (e.hold >= EGG_HOLD) {
        e.on = true; e.hold = 0;
        const got = w.eggs.filter(q => q.on).length, need = eggsNeeded(this.level.egg, w.eggs.length);
        this.ev({ type: 'egg', x: e.x, y: e.y, f: e.f, a: got, s: 'on' });
        if (!w.eggDone && allEggsFound(got, this.level.egg, w.eggs.length)) {
          w.eggDone = true;
          const name = this.level.egg?.name || EGG_NAME;
          this.banner(name.toUpperCase() + 'S FOUND', 'Rock Me, A-Modest!', '#c8e07a');
          this.ev({ type: 'eggSong', s: 'start' });
        }
      }
    } else if (pr.kind === 'tele') {
      this.holdTele(p, pr);
    } else if (pr.kind === 'feel') {
      const e = w.feels.find(q => q.id === pr.ref); if (!e || e.on) return;
      e.hold += DT;
      if (e.hold >= FEEL_HOLD) {
        e.on = true; e.hold = 0;
        const got = w.feels.filter(q => q.on).length, need = feelsNeeded(this.level.feel, w.feels.length);
        this.ev({ type: 'feel', x: e.x, y: e.y, f: e.f, a: got, s: 'on' });
        if (!w.feelDone && allFeelsFound(got, this.level.feel, w.feels.length)) {
          w.feelDone = true;
          this.banner('FILM FEELS!', 'Teleporter is free, no cooldown. Every trip restocks ammo — but it shorts out, and the Pack-a-Lunch room is no longer safe.', '#ffe07a');
          this.ev({ type: 'feel', s: 'done' });
          this.ev({ type: 'tele', s: 'short' });
        }
      }
    }
  }
  finishUpgrade(p: Player, ws: WeaponSlot) {
    ws.up = true; ws.upT = 0; const d = this.wdef(ws); ws.mag = d.mag; ws.res = d.reserve;
    this.banner(d.name.toUpperCase(), 'Packed a lunch!', '#c58bff'); this.ev({ type: 'upgraded', s: ws.id, p: p.id });
  }

  // ---------- crate ----------
  updateCrate() {
    const w = this.world, c = w.crate, cfg = this.level.box;
    if (c.state === 'spin') {
      c.t -= DT; c.tick -= DT;
      if (c.tick <= 0) { c.tick = 0.09; c.icon = this.crateRoll(); }
      if (c.t <= 0) {
        const owner = w.players.find(p => p.id === c.owner);
        const boxes = this.level.stations.filter(s => s.kind === 'crate');
        const canMove = boxes.length >= 2 && !(w.fx.firesale > 0);
        const teddy = canMove && rand(w) < teddyChance(c.uses, c.moves || 0);
        const pickId = teddy ? null : pickEntry(w, this.boxEntriesFor(owner));
        const roll = teddy ? { type: 'teddy' as const } : { type: 'gun' as const, id: pickId || START_WEAPON };
        if (roll.type === 'teddy') {
          if (owner) { owner.points += cfg.cost; owner.score += cfg.cost; }
          const next = pickOtherBox(w, boxes, c.station);
          const st = this.level.stations[next];
          c.state = 'flee'; c.t = 1.6; c.weapon = 'teddy'; c.icon = 'teddy'; c.owner = -1;
          c.hintF = st.f; c.hintX = st.x; c.hintY = st.y;
          this.ev({ type: 'crate', s: 'teddy', x: st.x, y: st.y, f: st.f, a: next });
          this.banner(TEDDY_NAME.toUpperCase(), 'The box is moving!', '#ffcf6a');
        } else {
          c.weapon = roll.id; c.icon = roll.id; c.state = 'ready'; c.t = CRATE_WAIT;
          this.ev({ type: 'crate', s: 'ready' });
        }
      }
    } else if (c.state === 'ready') { c.t -= DT; if (c.t <= 0) { c.state = 'idle'; c.owner = -1; this.ev({ type: 'crate', s: 'gone' }); } }
    else if (c.state === 'flee') {
      c.t -= DT;
      if (c.t <= 0) {
        const boxes = this.level.stations.filter(s => s.kind === 'crate');
        const next = boxes.find(s => s.id !== c.station) ? pickOtherBox(w, boxes, c.station) : c.station;
        // hint was already chosen when the teddy appeared; use it if it still points at a box
        if (this.level.stations[c.hintF !== undefined ? -1 : -1]) { /* noop */ }
        const dest = this.level.stations.find(s => s.kind === 'crate' && Math.hypot(s.x - c.hintX, s.y - c.hintY) < 4 && s.f === c.hintF) || this.level.stations[next];
        if (dest) c.station = dest.id;
        c.state = 'idle'; c.weapon = ''; c.icon = START_WEAPON; c.uses = 0; c.moves = (c.moves || 0) + 1;
        w.boxMoved = true; this.ev({ type: 'crate', s: 'moved', a: c.station, x: dest?.x, y: dest?.y, f: dest?.f });
      }
    }
  }
  /** What the box can hand this player now (Kino rules, see box.ts). Wall-buy guns on this map are never in it. */
  boxEntriesFor(owner: Player | undefined | null) {
    const lv = this.level, cfg = lv.box, guns = this.guns();
    const walls = new Set(lv.stations.filter(s => s.kind === 'gun').map(s => s.ref));
    const pool = (cfg.pool && cfg.pool.length ? cfg.pool : Object.keys(guns).filter(id => guns[id].crate && (cfg.weights[id] ?? 1) > 0))
      .filter(id => guns[id] && !walls.has(id) && id !== START_WEAPON && id !== WAFFE_ID);
    const held = new Set(owner ? owner.weapons.map(x => x.id) : []);
    const any = new Set<string>(); for (const p of this.world.players) for (const ws of p.weapons) any.add(ws.id);
    if (!(owner && (owner.chimps || 0) > 0)) pool.push(CHIMP.id); // AO: the chimp is in the box pool
    return boxEntries({ round: this.world.round, held, heldByAnyone: any, waffe: !!this.world.waffe && !!guns[WAFFE_ID], pool });
  }
  crateRoll(): string {
    const e = this.boxEntriesFor(null);
    return pickEntry(this.world, e.map(x => ({ id: x.id, w: 1 }))) || START_WEAPON;
  }

  // ---------- zombies ----------
  nearestPlayer(z: Zombie): Player | null {
    let best: Player | null = null, bd = 1e18;
    for (const p of this.world.players) {
      if (p.out || (p.downed && this.world.players.some(q => !q.out && !q.downed))) continue;
      const d = (p.x - z.x) ** 2 + (p.y - z.y) ** 2 + (p.f === z.f ? 0 : 1e9);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  /** True when a zombie stands somewhere the players can reach (or right next to it: window sills, door edges). */
  zombieReachable(z: Zombie): boolean {
    const F = this.level.floors[z.f], R = this.reach[z.f]; if (!F || !R) return true;
    const cx = Math.floor(z.x / C), cy = Math.floor(z.y / C);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const i = cellAt(F, cx + dx, cy + dy); if (i >= 0 && R[i]) return true; }
    return false;
  }
  /** Zombies must never live in rooms behind locked doors: any that end up there (or wait at a window that only
   *  opens into locked space) are removed at once and sent in again from a valid window / spawn, same health. */
  rescueStranded() {
    const w = this.world, lv = this.level;
    if (!w.zombies.length) return;
    // a teleport or a floor change can leave the reach map stale: refresh when a player stands outside it
    for (const p of w.players) { const F = lv.floors[p.f], i = cellOf(F, p.x, p.y); if (i >= 0 && !this.reach[p.f]?.[i]) { this.updateReach(); break; } }
    for (const z of w.zombies) {
      if (z.dieT > 0 || z.hp <= 0) continue;
      let far = false;
      if (z.state === 'out' && z.win >= 0 && w.winActive[z.win] && !this.winSpawnable(z.win) && lv.windows.some((_, i) => this.winSpawnable(i))) {
        z.offT = (z.offT || 0) + DT; far = z.offT >= 5;
      } else z.offT = 0;
      // AU failsafe (checked once a second per zombie): too far by walking path, or no closer for STALL_SECS, and out of
      // sight of every player -> quietly moved to a window / spawn near the nearest player (same zombie: no count or score change)
      let lost = false;
      if (z.state === 'in' && (w.tick + z.id) % 30 === 0) {
        const pdz = this.pathDistAt(z.f, z.x, z.y), seen = w.players.some(p => !p.out && p.f === z.f && Math.hypot(p.x - z.x, p.y - z.y) < C * 8);
        if (pdz >= 0 && (z.pdBest === undefined || pdz < z.pdBest - 1)) { z.pdBest = pdz; z.pdT = 0; } else z.pdT = (z.pdT || 0) + 1;
        lost = !seen && !w.inPap && pdz >= 0 && (pdz > FAR_STEPS || ((z.pdT || 0) >= STALL_SECS && pdz > 6));
      }
      const bad = z.state === 'in' ? (!this.zombieReachable(z) || (z.stuckN || 0) >= 10 || lost) : (z.win >= 0 && !w.winActive[z.win]) || far;
      if (!bad) continue;
      const wi = this.pickWindow(false);
      if (wi >= 0) { const win = lv.windows[wi]; z.x = win.spX; z.y = win.spY; z.f = win.f; z.state = 'out'; z.win = wi; z.tearT = 0; }
      else {
        const ok = lv.zspawns.filter(s => { const F = lv.floors[s.f], i = cellOf(F, s.x, s.y); return i >= 0 && !!this.reach[s.f]?.[i]; });
        if (!ok.length) continue;
        const ranked = ok.map(s => ({ s, d: this.pathDistAt(s.f, s.x, s.y) })).filter(e => e.d >= 0).sort((a, b) => a.d - b.d).slice(0, SPAWN_NEAREST).map(e => e.s);
        const sp = pick(w, ranked.length ? ranked : ok); z.x = sp.x; z.y = sp.y; z.f = sp.f; z.state = 'in'; z.win = -1;
      }
      z.lastX = z.x; z.lastY = z.y; z.vx = 0; z.vy = 0; z.stuckT = 0; z.stuckN = 0; z.offT = 0; z.pdBest = undefined; z.pdT = 0; z.ancX = undefined;
      this.ev({ type: 'zrespawn', a: z.id });
    }
  }
  updateZombies() {
    const w = this.world, lv = this.level;
    for (const z of w.zombies) {
      if (z.hitT > 0) z.hitT -= DT;
      if (z.swipe > 0) z.swipe -= DT;
      if (z.hp <= 0) continue; // a zombie playing its death animation can no longer walk or swipe
      const p = this.nearestPlayer(z);
      if (z.state !== 'in') { this.windowBehaviour(z, p); continue; }
      const F = lv.floors[z.f], nf = this.nav[z.f], G = navGrid(F), walk = (i: number) => !!F.navWalk[i] || (F.navDoorOf && F.navDoorOf[i] >= 0 && !!w.doorsOpen[F.navDoorOf[i]]);
      const ci = navAt(F, z.x, z.y); const cellI = cellOf(F, z.x, z.y);
      let dx = 0, dy = 0;
      const sameFloor = p && p.f === z.f;
      const pd = p ? Math.hypot(p.x - z.x, p.y - z.y) : 1e9;
      const lure = w.nades.find(n => n.lure && n.f === z.f);
      if (lure && Math.hypot(lure.x - z.x, lure.y - z.y) < C * 1.6) { dx = lure.x - z.x; dy = lure.y - z.y; }
      else if (lure) { const ni = ci >= 0 ? bestStep(G, nf.direct, ci, walk) : -1; if (ni >= 0) { dx = (ni % G.cols + 0.5) * G.cell - z.x; dy = (Math.floor(ni / G.cols) + 0.5) * G.cell - z.y; } else { dx = lure.x - z.x; dy = lure.y - z.y; } }
      else if (sameFloor && p && pd < C * 1.6) { dx = p.x - z.x; dy = p.y - z.y; }
      else if (cellI >= 0 && F.stairOf[cellI] >= 0 && p && p.f !== z.f) {
        // on stairs that lead toward the player's floor: keep walking across them
        const s = lv.stairs[F.stairOf[cellI]], v = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] }[s.dir]!;
        const sign = z.f === s.f ? 1 : -1; dx = v[0] * sign; dy = v[1] * sign;
      } else {
        const field = z.flank && pd > C * 3 ? nf.flank : nf.direct;
        const ni = ci >= 0 ? bestStep(G, field, ci, walk) : -1;
        if (ni >= 0) { dx = (ni % G.cols + 0.5) * G.cell - z.x; dy = (Math.floor(ni / G.cols) + 0.5) * G.cell - z.y; }
        else if (p && sameFloor) { dx = p.x - z.x; dy = p.y - z.y; }
      }
      let dl = Math.hypot(dx, dy);
      if (dl > 1e-6) { dx /= dl; dy /= dl; }
      // separation: steer away from close neighbours so they spread out instead of stacking
      let sx = 0, sy = 0;
      for (const o of w.zombies) {
        if (o === z || o.f !== z.f || o.state !== 'in') continue;
        const ox = z.x - o.x, oy = z.y - o.y, rr = z.r + o.r + 8, d2 = ox * ox + oy * oy;
        if (d2 >= rr * rr || d2 < 1e-4) continue;
        const d = Math.sqrt(d2), k = (rr - d) / rr * (o.type === 'brute' ? 1.6 : 1);
        sx += ox / d * k; sy += oy / d * k;
      }
      if (z.jitterT > 0) { z.jitterT -= DT; dx += z.jx; dy += z.jy; }
      dx += sx * 1.3; dy += sy * 1.3;
      dl = Math.hypot(dx, dy);
      const reach = p ? z.r + p.r + 4 : 0;
      let speed = z.speed;
      if (!lure && sameFloor && p && pd < reach - 2 && !p.downed) speed = 0;
      // smooth turning
      const tvx = dl > 1e-6 ? dx / dl * speed : 0, tvy = dl > 1e-6 ? dy / dl * speed : 0;
      z.vx += (tvx - z.vx) * 0.35; z.vy += (tvy - z.vy) * 0.35;
      z.x += (z.vx + z.kx * 4) * DT; z.y += (z.vy + z.ky * 4) * DT;
      z.kx *= 0.8; z.ky *= 0.8;
      if (p && sameFloor) z.ang = Math.atan2(p.y - z.y, p.x - z.x); else if (dl > 1e-6) z.ang = Math.atan2(dy, dx);
      this.collide(z, z.r, z.f, this.pSolid);
      const nfl = this.stairCross(z.x, z.y, z.f); if (nfl !== z.f) z.f = nfl;
      // stuck check: barely moved for a second while trying to move -> wiggle
      if (w.tick % 15 === 0) {
        const moved = Math.hypot(z.x - z.lastX, z.y - z.lastY);
        if (speed > 0 && moved < z.speed * 0.5 * 0.15) { z.stuckT += 0.5; if (z.stuckT >= 1) { const a = rand(w) * Math.PI * 2; z.jx = Math.cos(a) * 0.9; z.jy = Math.sin(a) * 0.9; z.jitterT = 0.6; z.stuckT = 0; z.stuckN = (z.stuckN || 0) + 1; } }
        else if (moved > C * 0.5) { z.stuckT = 0; z.stuckN = 0; } else z.stuckT = 0;
        z.lastX = z.x; z.lastY = z.y;
        // long-window progress: a wiggle can keep resetting the check above, so also watch net travel over 12 s
        if (z.ancX === undefined || Math.hypot(z.x - z.ancX, z.y - (z.ancY || 0)) > 80) { z.ancX = z.x; z.ancY = z.y; z.ancT = 0; }
        else if (z.state === 'in' && (!p || !sameFloor || pd > 160) && ((z.ancT = (z.ancT || 0) + 0.5) >= 12)) { z.stuckN = 10; z.ancT = 0; }
      }
      if (p && sameFloor) this.attack(z, p, pd < z.r + p.r + 7);
    }
    // hard de-overlap so nobody ends up inside anybody
    const zs = w.zombies;
    for (let a = 0; a < zs.length; a++) {
      const A = zs[a]; if (A.state === 'enter' || A.state === 'out') continue;
      for (let b = a + 1; b < zs.length; b++) {
        const B = zs[b]; if (B.f !== A.f || B.state === 'enter' || B.state === 'out') continue;
        const ddx = B.x - A.x, ddy = B.y - A.y, rr = A.r + B.r - 2, d2 = ddx * ddx + ddy * ddy;
        if (d2 >= rr * rr || d2 < 1e-4) continue;
        const dd = Math.sqrt(d2), push = (rr - dd) / dd * 0.5, wa = A.type === 'brute' ? 0.2 : 1, wb = B.type === 'brute' ? 0.2 : 1;
        if (A.state !== 'tear') { A.x -= ddx * push * wa; A.y -= ddy * push * wa; }
        if (B.state !== 'tear') { B.x += ddx * push * wb; B.y += ddy * push * wb; }
      }
    }
    for (const Z of zs) {
      if (Z.state !== 'in') continue;
      this.collide(Z, Z.r, Z.f, this.pSolid);
      for (const p of w.players) {
        if (p.f !== Z.f || p.out) continue;
        const px = p.x - Z.x, py = p.y - Z.y, pr = Z.r + p.r - 3, pd2 = px * px + py * py;
        if (pd2 < pr * pr && pd2 > 0.01) { const pdd = Math.sqrt(pd2), k2 = (pr - pdd) / pdd * 0.35; p.x += px * k2; p.y += py * k2; this.collide(p, p.r, p.f, this.pSolid); }
      }
    }
    if (zs.length && rand(w) < DT * 0.25) this.ev({ type: 'groan' });
  }
  windowBehaviour(z: Zombie, p: Player | null) {
    const w = this.world, win = this.level.windows[z.win];
    if (!win) { z.state = 'in'; return; }
    if (z.state === 'out') {
      const dx = win.outX - z.x, dy = win.outY - z.y, d = Math.hypot(dx, dy);
      if (d < 8) z.state = w.boards[z.win] > 0 && z.type !== 'skitter' ? 'tear' : 'enter';
      else { const s = Math.min(d, z.speed * DT); z.x += dx / d * s; z.y += dy / d * s; z.ang = Math.atan2(dy, dx); }
    } else if (z.state === 'tear') {
      z.ang = Math.atan2(win.cy - z.y, win.cx - z.x);
      if (w.boards[z.win] <= 0) z.state = 'enter';
      else {
        z.tearT += DT;
        if (z.tearT >= z.tear) { z.tearT = 0; w.boards[z.win]--; this.ev({ type: 'tear', x: win.cx, y: win.cy, f: win.f, a: win.id }); }
      }
      if (p && p.f === z.f) this.attack(z, p, Math.hypot(p.x - z.x, p.y - z.y) < 64);
    } else if (z.state === 'enter') {
      const dx = win.inX - z.x, dy = win.inY - z.y, d = Math.hypot(dx, dy);
      if (d < 6) z.state = 'in';
      else { const s = Math.min(d, z.speed * 0.9 * DT + (z.type === 'skitter' ? 1 : 0)); z.x += dx / d * s; z.y += dy / d * s; z.ang = Math.atan2(dy, dx); }
    }
  }
  attack(z: Zombie, p: Player, inReach: boolean) {
    if (z.attackT < 0) { z.attackT += DT; return; }
    if (!inReach || p.downed) { z.attackT = 0; z.atkRolled = false; return; }
    // one roll per approach (deterministic sim RNG, so online stays in sync): ~1 in 5 swing at once, the rest wind up as usual
    if (!z.atkRolled) { z.atkRolled = true; if (rand(this.world) < INSTANT_ATTACK_CHANCE) z.attackT = 0.45 - DT; }
    z.attackT += DT;
    if (z.attackT >= 0.45) { z.attackT = -0.65; z.swipe = 0.2; this.hurtPlayer(p, z.dmg, z.x, z.y); this.ev({ type: 'swipe', x: z.x, y: z.y, f: z.f }); }
  }

  // ---------- bullets ----------
  updateBullets() {
    const w = this.world, lv = this.level;
    for (let bi = w.bullets.length - 1; bi >= 0; bi--) {
      const b = w.bullets[bi]; let dead = false;
      const F = lv.floors[b.f], sp = Math.hypot(b.vx, b.vy), steps = Math.max(1, Math.ceil(sp * DT / 14)), sdt = DT / steps;
      for (let s = 0; s < steps && !dead; s++) {
        b.x += b.vx * sdt; b.y += b.vy * sdt;
        const layer = lv.collision && lv.collision[b.f];
        const prevX = b.x - b.vx * sdt, prevY = b.y - b.vy * sdt;
        const hit = layer && layer.bullet.length ? rayHit(prevX, prevY, b.x, b.y, layer.bullet, w.doorsOpen) : (this.bulletStop(F, cellOf(F, b.x, b.y)) ? { x: prevX, y: prevY, t: 0 } : null);
        if (hit) { if (b.bolt) this.plantBolt(b, hit.x, hit.y, -1); if (b.splash) this.explode(b, hit.x, hit.y); this.ev({ type: 'impact', x: hit.x, y: hit.y, f: b.f }); dead = true; break; }
        for (const z of w.zombies) {
          if (z.f !== b.f || z.hp <= 0 || b.hits.includes(z.id)) continue;
          const dx = z.x - b.x, dy = z.y - b.y;
          if (dx * dx + dy * dy > (z.r + 3) * (z.r + 3)) continue;
          b.hits.push(z.id);
          if (b.bolt && b.hits.length === 1) this.plantBolt(b, z.x, z.y, z.id);
          if (b.splash) { this.explode(b, b.x, b.y); dead = true; break; }
          const pl = w.players.find(q => q.id === b.owner);
          const def = pl ? this.wdef(pl.weapons[pl.cur]) : null;
          const id = pl ? pl.weapons[pl.cur].id : '';
          const chance = headChance(id, def?.pellets || 1, def?.snd, def?.mode);
          const head = rollHeadshot(chance, rand(w));
          const spot = head ? 'head' : bodySpot(rand(w));
          let dmg = b.dmg * spotMult(def, spot);
          // BO1 wonder weapons (Wunderwaffe DG-2 tesla, Thundergun fling) kill a normal zombie on any round
          if (def && (def as any).wonderKill) dmg = z.type === 'brute' ? Math.max(dmg, Math.ceil(z.maxhp * 0.25)) : z.hp + 1;
          this.damageZombie(z, dmg, b.owner, b.vx / sp, b.vy / sp, spot === 'head' ? 'head' : spot === 'neck' ? 'neck' : spot === 'limb' ? 'limb' : 'torso');

          if (b.pierce-- <= 0) { dead = true; break; }
        }
      }
      b.life -= DT;
      if (dead || b.life <= 0) w.bullets.splice(bi, 1);
    }
    for (let i = w.zombies.length - 1; i >= 0; i--) {
      const z = w.zombies[i];
      if (z.hp > 0) continue;
      z.dieT -= DT;
      if (z.dieT <= 0) w.zombies.splice(i, 1);
    }
  }
  explode(b: Bullet, x: number, y: number) {
    this.explodeAt(b.f, x, y, b.splash, b.dmg, b.owner, true);
  }
  explodeAt(f: number, x: number, y: number, radius: number, dmg: number, owner: number, explosive: boolean, selfHurt = true) {
    this.ev({ type: 'boom', x, y, f, a: radius });
    const w = this.world;
    for (const z of w.zombies) {
      if (z.f !== f || z.hp <= 0) continue;
      const d = Math.hypot(z.x - x, z.y - y);
      const k = splashScale(d, radius, z.r);
      if (k > 0) this.damageZombie(z, dmg * k, owner, (z.x - x) / (d || 1), (z.y - y) / (d || 1), 'torso', explosive ? { x, y } : undefined);
    }
    if (selfHurt) {
      for (const p of w.players) {
        if (p.out || p.f !== f) continue;
        const d = Math.hypot(p.x - x, p.y - y);
        const k = splashScale(d, radius, p.r);
        if (k > 0) this.hurtPlayer(p, dmg * k, x, y);
      }
    }
  }
  damageZombie(z: Zombie, dmg: number, owner: number, nx: number, ny: number, kind: 'torso' | 'head' | 'knife' | 'limb' | 'neck' = 'torso', blast?: { x: number; y: number }) {
    const w = this.world, p = w.players.find(q => q.id === owner);
    if (w.fx.onetap > 0) dmg = z.hp + 1;
    z.hp -= dmg; z.hitT = 0.08; z.kx += nx * (z.type === 'brute' ? 4 : 18); z.ky += ny * (z.type === 'brute' ? 4 : 18);
    if (blast && z.hp > 0) {
      const ref = explosiveCrawlerRef(z, dmg, z.hp, blast.x, blast.y, n => randInt(w, n));
      if (ref) this.makeCrawler(z);
    }
    this.ev({ type: 'hit', x: z.x, y: z.y, f: z.f, s: z.type, a: Math.atan2(ny, nx), p: (kind === 'head' ? 1 : 0) + (z.hp <= 0 ? 2 : 0) + (z.crawling ? 4 : 0) });
    const P = (D as any).points || { hit: 10, torso: 60, head: 100, knife: 130, limb: 50 };
    if (z.hp > 0) { if (p) this.addPoints(p, P.hit); }
    else this.killZombie(z, p || null, kind);
  }
  makeCrawler(z: Zombie) {
    if (z.crawling || !z.hasLegs) return;
    z.hasLegs = false; z.crawling = true; z.tier = 'walk'; z.spedUp = true;
    z.r = Math.min(z.r, CRAWL_RADIUS);
    const S = D.speed as any, band = S.crawl || [22, 30];
    z.speed = band[0] + (band[1] - band[0]) * 0.5;
    this.ev({ type: 'crawler', x: z.x, y: z.y, f: z.f, s: z.type });
  }
  killPoints(kind: string) {
    const P = (D as any).points || { torso: 60, head: 100, knife: 130, limb: 50, neck: 70, instaGun: 110, instaKnife: 130 };
    if (this.world.fx.onetap > 0) return kind === 'knife' ? (P.instaKnife || 130) : (P.instaGun || 110);
    if (kind === 'head') return P.head; if (kind === 'knife') return P.knife; if (kind === 'limb') return P.limb; if (kind === 'neck') return P.neck; return P.torso;
  }
  killZombie(z: Zombie, by: Player | null, kind: string = 'torso') {
    const w = this.world; z.hp = 0; if (z.dieT <= 0) z.dieT = 0.5;
    this.ev({ type: 'kill', x: z.x, y: z.y, f: z.f, s: z.type, p: kind === 'head' ? 1 : 0 });
    let dx = z.x, dy = z.y;
    if (z.state !== 'in') { const win = this.level.windows[z.win]; if (win) { dx = win.inX; dy = win.inY; } }
    // BO1 nova crawlers burst into a gas cloud whoever or whatever kills them (traps, blasts, players); not on a nuke or teleport wipe
    if (z.type === 'gremlin' && !z.gassed && kind !== 'tele' && kind !== 'nuke') {
      z.gassed = true;
      w.gases.push({ x: dx, y: dy, f: z.f, t: GAS_SECONDS, r: GAS_RADIUS });
      this.ev({ type: 'gas', x: dx, y: dy, f: z.f });
    }
    if (!by) return;
    by.kills++; this.addPoints(by, this.killPoints(kind));
    const remaining = w.zombies.filter(o => o.hp > 0).length;
    const lastOfSwarm = w.special && w.spawned >= w.toSpawn && remaining === 0;
    if (lastOfSwarm) this.spawnDrop('fullclip', dx, dy, z.f);
    else this.maybeDrop(dx, dy, z.f);
  }
  maybeDrop(x: number, y: number, f: number) {
    const w = this.world, d = D.drops;
    if (w.dropsRound >= (d.maxPerRound || 4)) return;
    const byChance = rand(w) < (d.chance || 0.02);
    const byPoints = (w.dropCredit || 0) >= (w.dropThresh || 2000);
    if (!byChance && !byPoints) return;
    const type = this.pickDrop();
    if (!type) return;
    if (byPoints) w.dropCredit = 0;
    w.dropsRound++;
    this.spawnDrop(type, x, y, f);
  }
  pickDrop(): string | null {
    const w = this.world, ids = POWER_IDS.slice();
    const broken = w.boards.filter(b => b < BOARDS).length;
    if (broken < (D.drops.carpenterMinBroken || 5)) {
      const i = ids.indexOf('boardblitz'); if (i >= 0) ids.splice(i, 1);
    }
    if (!w.boxMoved) {
      const i = ids.indexOf('firesale'); if (i >= 0) ids.splice(i, 1);
    }
    const filtered = w.lastDrop ? ids.filter(id => id !== w.lastDrop) : ids;
    const pool = filtered.length ? filtered : ids;
    if (!pool.length) return null;
    const type = pick(w, pool);
    w.lastDrop = type;
    return type;
  }

  // ---------- drops ----------
  spawnDrop(type: string, x: number, y: number, f: number) { this.world.drops.push({ id: this.world.nextId++, type, x, y, f, t: 20 }); this.ev({ type: 'drop', x, y, f, s: type }); }
  updateDrops() { const w = this.world; for (let i = w.drops.length - 1; i >= 0; i--) { w.drops[i].t -= DT; if (w.drops[i].t <= 0) w.drops.splice(i, 1); } }
  applyPower(p: Player, type: string, x: number, y: number) {
    const w = this.world, P = POWERS[type];
    if (type === 'fullclip') {
      // BO1 Max Ammo fills reserve and grenades/equipment, NOT the current magazine.
      for (const pl of w.players) {
        if (pl.out || pl.downed) continue;
        for (const ws of pl.weapons) { const d = this.wdef(ws); ws.res = d.reserve; }
        pl.nades = NADE.max;
        if (pl.clayOwned) pl.claymores = CLAY.ammo;
      }
    }
    else if (type === 'twicenice') w.fx.twice = P.dur || 30;
    else if (type === 'onetap') w.fx.onetap = P.dur || 30;
    else if (type === 'bigboom') { for (const z of w.zombies) { if (z.hp > 0) this.killZombie(z, null, 'nuke'); } w.zombies.length = 0; for (const q of w.players) if (!q.out && !q.downed) this.addPoints(q, ((D as any).points && (D as any).points.nuke) || 400); this.ev({ type: 'bigboom', x, y }); }
    else if (type === 'boardblitz') { w.boards.fill(BOARDS); for (const q of w.players) if (!q.out && !q.downed) this.addPoints(q, ((D as any).points && (D as any).points.carpenter) || 200); }
    else if (type === 'firesale') w.fx.firesale = P.dur || 30;
    this.banner(P.name.toUpperCase(), P.desc, '#ffd84a');
    this.ev({ type: 'power-up', s: type, x, y, p: p.id });
  }
  turnPowerOn() {
    const w = this.world, lv = this.level;
    w.power = true;
    for (const d of lv.doors) if (d.power) w.doorsOpen[d.id] = true;
    w.navDirty = true; this.updateReach();
    const cons = lv.power?.consequence || 'none';
    let sub = 'Machines that need power work now';
    if (lv.teleStage && lv.telePad) sub = 'Link the stage teleporter to the lobby pad for Pack-a-Lunch.';
    if (cons === 'gremlin') sub = (sub === 'Machines that need power work now' ? '' : sub + ' ') + GREMLIN_NAME + 's are coming.';
    else if (cons === 'brute') sub = 'Tougher brutes are on the way.';
    this.banner('POWER ON', sub.trim(), '#9fd0e8');
    this.ev({ type: 'power' });
  }

  trapPrompt(p: Player, i: number): Prompt {
    const w = this.world, tr = this.level.traps[i], st = w.traps[i], TRAP_NAME = trapName(tr?.kind), pr: Prompt = { kind: 'trap', ref: i, cost: 0, text: '', can: false, hold: false };
    if (!st) { pr.text = TRAP_NAME; return pr; }
    if (!w.power) { pr.text = TRAP_NAME + ' needs the power on'; return pr; }
    if (st.on) { pr.text = TRAP_NAME + ' is live (' + Math.ceil(st.t) + 's)'; return pr; }
    if (st.cd > 0) { pr.text = TRAP_NAME + ' recharging (' + Math.ceil(st.cd) + 's)'; return pr; }
    pr.can = true; pr.cost = tr.cost || TRAP_COST; pr.text = 'Activate ' + TRAP_NAME;
    return pr;
  }

  offerTele(p: Player, offer: (d: number, max: number, pr: Prompt) => void) {
    const w = this.world, lv = this.level, tel = w.tele;
    const trySpot = (kind: 'stage' | 'pad', d: number) => {
      const pr = this.telePrompt(p, kind);
      if (pr) offer(d, TELE_RADIUS, pr);
    };
    if (lv.teleStage && nearSpot(lv.teleStage, p.f, p.x, p.y)) trySpot('stage', Math.hypot(lv.teleStage.x - p.x, lv.teleStage.y - p.y));
    lv.telePads.forEach((pad, i) => { if (nearSpot(pad, p.f, p.x, p.y)) { const pr = this.telePrompt(p, 'pad', i); if (pr) offer(Math.hypot(pad.x - p.x, pad.y - p.y), TELE_RADIUS, pr); } });
  }

  telePrompt(p: Player, kind: 'stage' | 'pad', pi = 0): Prompt | null {
    const w = this.world, lv = this.level, tel = w.tele, n = lv.telePads.length;
    if (!lv.teleStage || !n || !lv.papSpot) return null;
    const done = tel.pads || 0, count = (m: number) => { let c = 0; for (let i = 0; i < n; i++) if (m & (1 << i)) c++; return c; };
    const pr: Prompt = { kind: 'tele', ref: kind === 'stage' ? 0 : 1 + pi, cost: w.feelDone ? 0 : TELE_COST, text: '', can: false, hold: false };
    if (!w.power) { pr.text = 'The teleporter needs the power on'; return pr; }
    if (kind === 'stage') {
      if (tel.phase === 'idle') { pr.text = 'Hold USE to start linking the teleporter'; pr.can = true; pr.hold = true; }
      else if (tel.phase === 'await_pad') { pr.text = n > 1 ? `Now link the pads (${count(done)}/${n})` : 'Now link the lobby pad'; pr.can = false; }
      else if (tel.phase === 'ready') { pr.text = w.feelDone ? 'Use the shorted teleporter — Pack-a-Lunch (30s, no cooldown)' : 'Use the teleporter — Pack-a-Lunch (30s)'; pr.can = true; }
      else if (tel.phase === 'windup') { pr.text = 'Teleporting...'; }
      else if (tel.phase === 'away' || tel.phase === 'eeroom') { pr.text = 'Teleporter in use'; }
      else { pr.text = 'Teleporter cooling down (' + Math.ceil(tel.t) + 's)'; }
    } else {
      if (tel.phase === 'await_pad' && (done & (1 << pi))) { pr.text = `Pad linked (${count(done)}/${n})`; }
      else if (tel.phase === 'await_pad') { pr.text = n > 1 ? `Hold USE to link this pad (${count(done)}/${n} done)` : 'Hold USE to link the pad'; pr.can = true; pr.hold = true; }
      else if (tel.phase === 'ready') { pr.text = 'Linked — use the stage teleporter'; }
      else if (w.inPap) { pr.text = 'Return in ' + Math.ceil(tel.t) + 's'; }
      else { pr.text = 'Lobby teleporter pad'; }
    }
    return pr;
  }

  holdTele(p: Player, pr: Prompt) {
    const w = this.world, tel = w.tele;
    if (!pr.can || !w.power) return;
    tel.hold += DT;
    if (tel.hold < TELE_LINK_HOLD) return;
    tel.hold = 0;
    if (pr.ref === 0 && tel.phase === 'idle') {
      tel.phase = 'await_pad'; tel.owner = p.id; tel.pads = 0;
      const n = this.level.telePads.length;
      this.banner('LINK STARTED', n > 1 ? `Activate all ${n} link pads to finish the link` : 'Activate the lobby pad to finish the link', '#9fd0e8');
      this.ev({ type: 'tele', s: 'link', p: p.id });
    } else if (pr.ref >= 1 && tel.phase === 'await_pad') {
      const n = this.level.telePads.length, bit = 1 << (pr.ref - 1), all = (1 << n) - 1;
      if ((tel.pads || 0) & bit) return;
      tel.pads = (tel.pads || 0) | bit;
      if ((tel.pads & all) !== all) { let c = 0; for (let i = 0; i < n; i++) if (tel.pads & (1 << i)) c++; this.banner('PAD LINKED', `${c} of ${n} pads linked`, '#9fd0e8'); this.ev({ type: 'tele', s: 'link', p: p.id }); return; }
      tel.phase = 'ready'; tel.owner = p.id;
      this.banner('TELEPORTER LINKED', 'Ride it from the stage', '#9fd0e8');
      this.ev({ type: 'tele', s: 'ready', p: p.id });
    }
  }

  useTele(p: Player, pr: Prompt) {
    const w = this.world, tel = w.tele, lv = this.level;
    if (pr.ref !== 0 || tel.phase !== 'ready' || !lv.papSpot || !lv.teleStage) return;
    if (!nearSpot(lv.teleStage, p.f, p.x, p.y)) return;
    if (TELE_COST && !w.feelDone && !this.pay(p, TELE_COST)) return;
    tel.phase = 'windup'; tel.t = TELE_DELAY; tel.owner = p.id;
    this.teleportNuke(lv.teleStage.x, lv.teleStage.y, lv.teleStage.f);
    this.ev({ type: 'tele', s: 'windup', p: p.id });
  }

  /** teleport_nuke: nearby regular zombies are pulled into the PaP pit (script deals lethal damage; the pit is the requested window-farm). */
  teleportNuke(x: number, y: number, f: number) {
    const w = this.world, pit = this.level.pit || this.level.papSpot;
    for (const z of w.zombies) {
      if (z.hp <= 0 || z.f !== f || z.type === 'skitter' || z.type === 'brute') continue;
      if (Math.hypot(z.x - x, z.y - y) > TELE_NUKE_RANGE) continue;
      if (pit) {
        { const u = (rand(w) - 0.5) * 80 * ((pit as any).m || 1), v = (rand(w) - 0.5) * 80 * ((pit as any).m || 1), a = (pit as any).ang || 0; z.f = pit.f; z.x = pit.x + u * Math.cos(a) - v * Math.sin(a); z.y = pit.y + u * Math.sin(a) + v * Math.cos(a); } // AS: pit area follows size + angle
        z.state = 'in'; z.win = -1;
      } else this.killZombie(z, null, 'tele');
    }
  }

  arrivePap() {
    const w = this.world, lv = this.level, tel = w.tele, dest = lv.papSpot!;
    const owner = w.players.find(q => q.id === tel.owner) || w.players[0];
    for (const pl of w.players) {
      if (pl.out) continue;
      if (nearSpot(lv.teleStage, pl.f, pl.x, pl.y, TELE_RADIUS + 20) || pl.id === tel.owner) {
        pl.f = dest.f; pl.x = dest.x + (pl.id - (owner ? owner.id : 0)) * 18; pl.y = dest.y + 28;
        if (w.feelDone) this.refillLoadout(pl);
      }
    }
    tel.phase = 'away'; tel.t = PAP_ROOM_SECONDS;
    w.inPap = true; w.papThreatT = 2;
    this.banner('PACK-A-LUNCH', w.feelDone ? '30 seconds. The room is not safe!' : '30 seconds, then you go back. Take your gun!', '#c58bff');
    this.ev({ type: 'tele', s: 'use', x: dest.x, y: dest.y, f: dest.f, p: tel.owner });
    if (w.feelDone) this.papIntrude(true);
  }

  /** After Film Feels: chance (scaled by round) that zombies warp into the Pack-a-Lunch room itself. */
  papIntrude(arrival: boolean) {
    const w = this.world, dest = this.level.papSpot; if (!dest || !w.feelDone) return;
    const chance = Math.min(0.85, (arrival ? 0.35 : 0.18) + 0.03 * w.round);
    if (rand(w) >= chance) return;
    const n = 1 + Math.min(4, Math.floor(w.round / 6) + (arrival ? 1 : 0));
    const pool = w.zombies.filter(z => z.hp > 0 && z.state === 'in' && z.type === 'walker' && z.f !== dest.f && !z.crawling);
    let sent = 0;
    for (const z of pool) {
      if (sent >= n) break;
      if (rand(w) > 0.5 && sent > 0) continue;
      z.f = dest.f; z.x = dest.x + (rand(w) - 0.5) * 70; z.y = dest.y + 40 + (rand(w) - 0.5) * 50;
      z.state = 'in'; z.win = -1; sent++;
    }
    if (sent) this.ev({ type: 'tele', s: 'intrude', a: sent, f: dest.f, x: dest.x, y: dest.y });
  }

  refillLoadout(p: Player) {
    for (const ws of p.weapons) {
      const d = this.wdef(ws);
      ws.mag = d.mag; ws.res = d.reserve;
    }
    p.nades = NADE.max;
    if (p.clayOwned) p.claymores = CLAY.ammo;
  }

  updateTele() {
    const w = this.world, tel = w.tele;
    if (tel.phase === 'windup') {
      tel.t -= DT;
      if (tel.t <= 0) this.arrivePap();
    } else if (tel.phase === 'away') {
      tel.t -= DT;
      if (w.feelDone && w.inPap) {
        w.papThreatT -= DT;
        if (w.papThreatT <= 0) { this.papIntrude(false); w.papThreatT = 3.5 + rand(w) * 2; }
      }
      if (tel.t <= 0) this.leavePap();
    } else if (tel.phase === 'eeroom') {
      tel.t -= DT;
      if (tel.t <= 0) this.finishReturn(false);
    } else if (tel.phase === 'cooldown') {
      tel.t -= DT;
      if (tel.t <= 0) { tel.phase = 'idle'; tel.t = 0; this.ev({ type: 'tele', s: 'cool' }); }
    }
  }

  leavePap() {
    const w = this.world, tel = w.tele, lv = this.level;
    const detour = !lv.sideSpot ? false : rand(w) < EEROOM_CHANCE;
    if (detour && lv.sideSpot) {
      for (const pl of w.players) {
        if (pl.out) continue;
        if (lv.papSpot && pl.f === lv.papSpot.f) {
          this.dropUnfinishedGun(pl);
          pl.f = lv.sideSpot.f; pl.x = lv.sideSpot.x; pl.y = lv.sideSpot.y; if (lv.sideSpot.ang != null) pl.ang = lv.sideSpot.ang - Math.PI / 2; // AS: arrive facing the spot's turn
        }
      }
      w.inPap = false;
      tel.phase = 'eeroom'; tel.t = EEROOM_SECONDS;
      if (rand(w) < EEROOM_DROP_CHANCE) this.spawnDrop(this.pickDrop() || 'fullclip', lv.sideSpot.x, lv.sideSpot.y, lv.sideSpot.f);
      this.banner('SIDE ROOM', 'A short detour...', '#c8a0e8');
      this.ev({ type: 'tele', s: 'eeroom' });
      return;
    }
    this.finishReturn(true);
  }

  dropUnfinishedGun(pl: Player) {
    const lv = this.level;
    for (let i = pl.weapons.length - 1; i >= 0; i--) {
      if (pl.weapons[i].upT > 0) {
        pl.weapons.splice(i, 1);
        if (pl.cur >= pl.weapons.length) pl.cur = Math.max(0, pl.weapons.length - 1);
      }
    }
    if (!pl.weapons.length) {
      const d = lv.guns[START_WEAPON] || Object.values(lv.guns)[0];
      if (d) pl.weapons.push({ id: START_WEAPON, up: false, mag: d.mag, res: d.reserve, upT: 0 });
      pl.cur = 0;
    }
  }

  finishReturn(fromPap: boolean) {
    const w = this.world, tel = w.tele, lv = this.level, pad = lv.telePad || lv.pspawn;
    for (const pl of w.players) {
      if (pl.out) continue;
      const here = lv.papSpot && pl.f === lv.papSpot.f || (lv.sideSpot && pl.f === lv.sideSpot.f);
      if (!here && !w.inPap) continue;
      if (fromPap) this.dropUnfinishedGun(pl);
      pl.f = pad.f; pl.x = pad.x + pl.id * 16; pl.y = pad.y + 10;
    }
    w.inPap = false;
    const cd = teleCooldown(w.feelDone);
    if (cd <= 0) {
      tel.phase = 'ready'; tel.t = 0; tel.hold = 0;
      this.banner('TELEPORT BACK', 'The shorted booth is ready whenever you are', '#ffe07a');
    } else {
      tel.phase = 'cooldown'; tel.t = cd; tel.hold = 0;
      this.banner('TELEPORT BACK', 'The booth cools down, then you link it again', '#9fd0e8');
    }
    this.ev({ type: 'tele', s: 'return', x: pad.x, y: pad.y, f: pad.f });
  }

  /** Cling-tex is the only grenade. Press NADE to pull it (READY), hold aim then release to throw. It cannot be cooked: the
   *  2 s fuse only starts when it sticks, so holding aim never burns it. NADE again while ready and not aiming cancels. */
  updatePlayerNade(p: Player, cmd: Cmd) {
    if (cmd.clay && p.clayOwned && p.claymores > 0) this.placeClaymore(p);
    if (cmd.nade && !p.nadeArmed && (p.nades > 0 || (p.chimps || 0) > 0)) {
      p.nadeArmed = true; p.nadeKind = (p.chimps || 0) > 0 ? 'chimp' : 'sticky'; p.cookT = 0; (p as any).armTick = this.world.tick;
      this.ev({ type: 'nade', s: 'pin', x: p.x, y: p.y, f: p.f, p: p.id });
    } else if (cmd.nade && p.nadeArmed && p.cookT <= 0 && !cmd.aiming && this.world.tick - ((p as any).armTick ?? -99) <= QUICK_NADE_TICKS) {
      // AL: a fast double-tap = quick throw where you're facing (default power); a single / slow tap stays the aimed throw
      this.throwNade(p, { ...cmd, aim: cmd.aim, power: 70 });
    } else if (cmd.nade && p.nadeArmed && p.cookT <= 0 && !cmd.aiming) {
      p.nadeArmed = false; p.cookT = 0;
      this.ev({ type: 'nade', s: 'cancel', p: p.id });
    }
    if (p.nadeArmed) {
      if (cmd.aiming) {
        if (!p.prevAiming) this.ev({ type: 'nade', s: 'aim', x: p.x, y: p.y, f: p.f, p: p.id });
        p.cookT = Math.min(p.cookT + DT, 0.5);   // only marks "aiming"; there is no overcook
      } else if (p.prevAiming && p.cookT > 0) {
        this.throwNade(p, cmd);
      }
    }
    p.prevAiming = cmd.aiming;
  }
  throwNade(p: Player, cmd: Cmd) {
    const w = this.world, chimp = p.nadeKind === 'chimp' && (p.chimps || 0) > 0;
    if (chimp) p.chimps = (p.chimps || 0) - 1; else p.nades = Math.max(0, p.nades - 1);
    p.nadeArmed = false; p.cookT = 0;
    const power = (cmd.power || 70) / 100;
    const ang = p.ang;
    const spd = NADE.throwSpeedMin + (NADE.throwSpeed - NADE.throwSpeedMin) * power;
    const n: Nade = {
      id: w.nextId++, owner: p.id, x: p.x + Math.cos(ang) * 16, y: p.y + Math.sin(ang) * 16, z: 18, f: p.f,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, vz: NADE.tossVz * (0.7 + 0.4 * power), fuse: NADE_FLIGHT_FUSE, rest: false,
      kind: chimp ? 'chimp' : 'sticky', stuck: -1
    };
    if (chimp) n.fuse = 99; // armed when it lands
    w.nades.push(n);
    this.ev({ type: 'nade', s: 'throw', x: n.x, y: n.y, f: n.f, p: p.id, a: STICKY.fuse });
  }
  nadeLanding(p: Player, cmd: Cmd): { x: number; y: number; f: number } | null {
    if (!p.nadeArmed || !cmd.aiming) return null;
    const power = (cmd.power || 70) / 100;
    const spd = NADE.throwSpeedMin + (NADE.throwSpeed - NADE.throwSpeedMin) * power;
    const t = Math.min(0.9, 0.35 + 0.5 * power);
    return { x: p.x + Math.cos(p.ang) * spd * t, y: p.y + Math.sin(p.ang) * spd * t, f: p.f };
  }
  /** AP: a crossbow bolt sticks where it hits (a zombie or the wall); PaP bolts lure like a chimp */
  plantBolt(b: Bullet, x: number, y: number, zid: number) {
    const w = this.world;
    w.nades.push({ id: w.nextId++, x, y, z: 10, f: b.f, vx: 0, vy: 0, vz: 0, fuse: b.up ? BOLT.upFuse : BOLT.fuse, owner: b.owner, rest: true, kind: 'bolt', stuck: zid, lure: b.up || undefined } as Nade);
    if (b.up) w.navDirty = true;
  }
  updateNades() {
    const w = this.world, lv = this.level;
    for (let i = w.nades.length - 1; i >= 0; i--) {
      const n = w.nades[i];
      n.fuse -= DT;
      if (n.stuck >= 0) {
        const z = w.zombies.find(o => o.id === n.stuck && o.hp > 0);
        if (z) { n.x = z.x; n.y = z.y; n.f = z.f; n.z = 10; }
        else n.stuck = -1;
      } else if (!n.rest) {
        const ox = n.x, oy = n.y;
        n.x += n.vx * DT; n.y += n.vy * DT; n.z += n.vz * DT; n.vz -= NADE.gravity * DT;
        if (n.kind === 'sticky') {
          for (const z of w.zombies) {
            if (z.f !== n.f || z.hp <= 0) continue;
            if (Math.hypot(z.x - n.x, z.y - n.y) <= z.r + 4) {
              n.stuck = z.id; n.vx = n.vy = n.vz = 0; n.rest = true; n.fuse = STICKY.fuse;
              this.ev({ type: 'nade', s: 'stick', x: n.x, y: n.y, f: n.f, p: z.id });
              break;
            }
          }
        }
        const layer = lv.collision && lv.collision[n.f];
        if (n.stuck < 0 && layer && layer.bullet && layer.bullet.length) {
          const hit = rayHit(ox, oy, n.x, n.y, layer.bullet, w.doorsOpen);
          if (hit) {
            n.x = hit.x; n.y = hit.y;
            if (n.kind === 'sticky') {
              n.vx = n.vy = n.vz = 0; n.z = 8; n.rest = true; n.fuse = STICKY.fuse;
              this.ev({ type: 'nade', s: 'stick', x: n.x, y: n.y, f: n.f });
            } else {
              if (Math.abs(n.vx) >= Math.abs(n.vy)) n.vx *= -0.55; else n.vy *= -0.55;
              n.vx *= 0.7; n.vy *= 0.7; n.vz *= 0.7;
              this.ev({ type: 'nade', s: 'bounce', x: n.x, y: n.y, f: n.f });
            }
          }
        }
        if (n.stuck < 0 && n.z <= 0) {
          n.z = 0;
          if (n.kind === 'sticky') { n.vx = n.vy = n.vz = 0; n.rest = true; n.fuse = STICKY.fuse; this.ev({ type: 'nade', s: 'stick', x: n.x, y: n.y, f: n.f }); }
          else {
            n.vz = -n.vz * 0.35; n.vx *= 0.6; n.vy *= 0.6;
            if (Math.abs(n.vz) < 40 && Math.hypot(n.vx, n.vy) < 30) { n.vx = 0; n.vy = 0; n.vz = 0; n.rest = true; }
            else this.ev({ type: 'nade', s: 'bounce', x: n.x, y: n.y, f: n.f });
          }
        }
        if (n.stuck < 0) { const nfl = this.stairCross(n.x, n.y, n.f); if (nfl !== n.f) n.f = nfl; }
      }
      if (n.kind === 'chimp' && n.rest && !n.lure) { n.lure = true; n.fuse = CHIMP.fuse; w.navDirty = true; this.ev({ type: 'nade', s: 'chimp', x: n.x, y: n.y, f: n.f, p: n.owner }); }
      if (n.fuse <= 0) {
        if (n.lure) w.navDirty = true;
        if (n.kind === 'bolt') { const up = !!n.lure; this.ev({ type: 'nade', s: 'explode', x: n.x, y: n.y, f: n.f, p: n.owner }); this.explodeAt(n.f, n.x, n.y, up ? BOLT.upSplash : BOLT.splash, up ? BOLT.upDamage : BOLT.damage, n.owner, true, false); }
        else this.detonateNade(n.x, n.y, n.f, n.owner, n.kind);
        w.nades.splice(i, 1);
      }
    }
  }
  detonateNade(x: number, y: number, f: number, owner: number, kind: 'frag' | 'sticky' | 'chimp' = 'frag') {
    if (kind === 'chimp') { this.ev({ type: 'nade', s: 'explode', x, y, f, p: owner, a: 2 } as any); this.explodeAt(f, x, y, CHIMP.splash, CHIMP.damage, owner, true, true); return; }
    const extra = nadeExtraDamage(this.world.round, n => randInt(this.world, n));
    const splash = kind === 'sticky' ? STICKY.splash : NADE.splash;
    const dmg = (kind === 'sticky' ? STICKY.damage : NADE.damage) + extra;
    this.ev({ type: 'nade', s: 'explode', x, y, f, p: owner });
    this.explodeAt(f, x, y, splash, dmg, owner, true, true);
  }

  placeClaymore(p: Player) {
    const w = this.world;
    p.claymores = Math.max(0, p.claymores - 1);
    const m: Mine = { id: w.nextId++, owner: p.id, x: p.x + Math.cos(p.ang) * 22, y: p.y + Math.sin(p.ang) * 22, f: p.f, ang: p.ang, t: 0.25, beep: false };
    w.mines.push(m);
    this.ev({ type: 'clay', s: 'place', x: m.x, y: m.y, f: m.f, p: p.id, a: m.ang });
  }
  updateMines() {
    const w = this.world;
    for (let i = w.mines.length - 1; i >= 0; i--) {
      const m = w.mines[i];
      if (!m.beep) {
        if (m.t > 0) { m.t -= DT; continue; }
        for (const z of w.zombies) {
          if (z.hp <= 0 || z.f !== m.f || z.state !== 'in') continue;
          const dx = z.x - m.x, dy = z.y - m.y, d = Math.hypot(dx, dy);
          if (d > CLAY.radius || d < CLAY.minDist) continue;
          const fwdX = Math.cos(m.ang), fwdY = Math.sin(m.ang);
          const dot = (dx * fwdX + dy * fwdY) / (d || 1);
          if (dot > CLAY.detectionDot) { m.beep = true; m.t = CLAY.beep; this.ev({ type: 'clay', s: 'beep', x: m.x, y: m.y, f: m.f }); break; }
        }
      } else {
        m.t -= DT;
        if (m.t <= 0) {
          this.ev({ type: 'clay', s: 'explode', x: m.x, y: m.y, f: m.f });
          this.explodeAt(m.f, m.x, m.y, CLAY.splash, CLAY.damage + nadeExtraDamage(w.round, n => randInt(w, n)), m.owner, true, true);
          w.mines.splice(i, 1);
        }
      }
    }
  }


  updateTraps() {
    const w = this.world, lv = this.level;
    for (let i = 0; i < lv.traps.length; i++) {
      const tr = lv.traps[i], st = w.traps[i]; if (!st) continue;
      if (st.on) {
        st.t -= DT;
        st.hit = Math.max(0, st.hit - DT);
        if (tr.kind === 'turret') {
          st.fire = (st.fire || 0) - DT;
          if (st.fire <= 0) {
            const c = trapCenter(tr); let best: Zombie | null = null, bd = TURRET_RANGE;
            for (const z of w.zombies) { if (z.hp <= 0 || z.dieT > 0 || z.f !== tr.f || z.state !== 'in') continue; const d = Math.hypot(z.x - c.x, z.y - c.y); if (d < bd && hasLOS(c.x, c.y, z.x, z.y, lv.collision[tr.f]?.bullet || [], w.doorsOpen)) { bd = d; best = z; } }
            if (best) {
              st.fire = TURRET_RATE;
              const dmg = Math.max(120, Math.ceil(best.maxhp * 0.34));
              this.ev({ type: 'trap', s: 'shot', x: c.x, y: c.y, f: tr.f, p: i, a: Math.round(best.x), b: Math.round(best.y) } as any);
              best.hp -= dmg; best.hitT = 0.1;
              if (best.hp <= 0) this.killZombie(best, null, 'trap');
            }
          }
        }
        for (const z of w.zombies) {
          if (tr.kind === 'turret') break;
          if (z.hp <= 0 || z.f !== tr.f || z.state !== 'in') continue;
          if (inTrap(tr, z.x, z.y)) { this.ev({ type: 'trap', s: 'zap', x: z.x, y: z.y, f: z.f, p: i }); this.killZombie(z, null, 'trap'); }
        }
        for (const p of w.players) {
          if (p.out || p.downed || p.f !== tr.f || p.inv > 0) continue;
          if (inTrap(tr, p.x, p.y)) {
            // BO1: a shock (damage over time + slowdown), never an instant kill
            this.hurtPlayer(p, TRAP_PLAYER_DPS * DT, trapCenter(tr).x, trapCenter(tr).y);
            if ((p.shockT || 0) <= 0) this.ev({ type: 'trap', s: 'zap_player', p: p.id, f: p.f, x: p.x, y: p.y });
            p.shockT = TRAP_SHOCK_T;
          }
        }
        if (st.t <= 0) {
          st.on = false; st.t = 0; st.cd = trapCd(tr.kind);
          const c = trapCenter(tr);
          this.ev({ type: 'trap', s: 'end', x: c.x, y: c.y, f: tr.f, p: i });
        }
      } else if (st.cd > 0) {
        st.cd -= DT;
        if (st.cd <= 0) { st.cd = 0; const c = trapCenter(tr); this.ev({ type: 'trap', s: 'ready', x: c.x, y: c.y, f: tr.f, p: i }); }
      }
    }
  }

  updateGas() {


    const w = this.world;
    for (let i = w.gases.length - 1; i >= 0; i--) {
      const g = w.gases[i]; g.t -= DT;
      if (g.t <= 0) { w.gases.splice(i, 1); continue; }
      for (const p of w.players) {
        if (p.out || p.downed || p.f !== g.f || p.inv > 0) continue;
        if (Math.hypot(p.x - g.x, p.y - g.y) <= g.r) this.hurtPlayer(p, GAS_DPS * DT, g.x, g.y);
      }
    }
  }
}

export function newPlayer(id: number, lv: Level, slot: number): Player {
  const d = lv.guns[START_WEAPON] || Object.values(lv.guns)[0], off = [[0, 0], [30, 0], [0, 30], [30, 30]][slot] || [0, 0];
  return {
    id, name: 'Player ' + (id + 1), x: lv.pspawn.x + off[0], y: lv.pspawn.y + off[1], f: lv.pspawn.f, r: 14, ang: -Math.PI / 2, vx: 0, vy: 0,
    hp: D.player.hp, maxhp: D.player.hp, lastHurt: -99, inv: 0, downed: false, downT: 0, selfRevive: false, bleedT: 0, reviveBy: -1, reviveT: 0, out: false,
    weapons: [{ id: START_WEAPON, up: false, mag: d.mag, res: (d as any).startReserve ?? d.reserve, upT: 0 }], cur: 0, reloadT: 0, fireCd: 0, prevFire: 0, burstLeft: 0, perks: {},
    points: D.player.startPoints, score: 0, kills: 0, prevUse: 0, repT: 0, repairPts: 0, moving: false, firedT: 0,
    nades: 0, nadeArmed: false, cookT: 0, prevAiming: 0, 
    claymores: 0, clayOwned: false, howie: false
  };
}
