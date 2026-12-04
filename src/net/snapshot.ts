/* Snapshot encoding for online co-op.
   The host flattens the world into a map of small keys -> compact arrays (positions quantized to
   0.1 px, angles to 0.01 rad). A delta is only the keys that changed vs a baseline the client has
   acknowledged, plus the keys that disappeared. Players are split into a fast-changing part ("p")
   and a rarely changing loadout ("pw") so loadouts cost nothing most ticks. */
import type { World, Zombie, Player, Bullet, Nade, Mine, Drop } from '../sim/types';

export type Flat = Record<string, any>;
/** set: whole values; pat: changed array slots as [index, value, index, value...]; del: removed keys. */
export interface Delta { s: number; b: number; set: Flat; pat?: Flat; del?: string[] }
/** Host-side memory so a bullet is sent once (spawn point + velocity) and clients fly it themselves. */
export interface FlatCache { bul: Map<number, [number, number, number]> }
export const newCache = (): FlatCache => ({ bul: new Map() });

const q1 = (v: number) => Math.round(v * 10) / 10 + 0; // + 0 turns -0 into 0
const q2 = (v: number) => Math.round(v * 100) / 100 + 0;
const ZT = ['walker', 'brute', 'skitter', 'gremlin'] as const;
const ZS = ['out', 'tear', 'enter', 'in'] as const;
const TIER = ['walk', 'run', 'sprint'] as const;

export function flatten(w: World, cache: FlatCache = newCache()): Flat {
  const f: Flat = {};
  f.g = [w.tick, w.round, w.roundState === 'active' ? 1 : 0, q1(w.breakT), w.power ? 1 : 0, w.mode === 'over' ? 1 : 0, w.special ? 1 : 0,
    w.toSpawn, w.spawned, w.feelDone ? 1 : 0, w.eggDone ? 1 : 0, w.inPap ? 1 : 0, w.boxMoved ? 1 : 0];
  f.fx = [q1(w.fx.twice), q1(w.fx.onetap), q1(w.fx.firesale)];
  f.doors = w.doorsOpen.map(b => (b ? 1 : 0)).join('');
  f.boards = w.boards.join('');
  f.win = w.winActive.map(b => (b ? 1 : 0)).join('');
  f.pt = [q1(w.papThreatT), q1(w.tele.hold)];
  const c = w.crate; f.crate = [c.station, c.state, q1(c.t), c.weapon, c.icon, c.owner, c.uses, c.hintF, q1(c.hintX), q1(c.hintY), c.tick, c.moves || 0];
  f.traps = w.traps.map(t => [t.on ? 1 : 0, q1(t.t), q1(t.cd)]);
  f.tele = [w.tele.phase, q1(w.tele.t), w.tele.owner, w.tele.pads || 0];
  f.feels = w.feels.map(e => (e.on ? 1 : 0)).join('');
  f.eggs = w.eggs.map(e => (e.on ? 1 : 0)).join('');
  f.gases = w.gases.map(g => [q1(g.x), q1(g.y), g.f, q1(g.t), g.r]);
  for (const p of w.players) {
    f['p' + p.id] = [q1(p.x), q1(p.y), p.f, q2(p.ang), Math.round(p.hp), p.downed ? 1 : 0, p.out ? 1 : 0, q1(p.inv), q1(p.reloadT), q1(p.firedT),
      p.moving ? 1 : 0, p.cur, p.points, p.score, p.kills, p.nadeArmed ? 1 : 0, q1(p.cookT), q1(p.bleedT), q1(p.reviveT), p.selfRevive ? 1 : 0, p.nades, p.claymores, q1(p.repT), q1(p.downT), q1(p.vx), q1(p.vy), q2(p.shockT || 0), p.gone ? 1 : 0];
    f['pw' + p.id] = [p.name, p.maxhp, p.weapons.map(s => [s.id, s.up ? 1 : 0, s.mag, s.res, q1(s.upT)]), Object.keys(p.perks).join(','), p.clayOwned ? 1 : 0, p.howie ? 1 : 0, p.nadeKind, p.crew ?? -1];
  }
  for (const z of w.zombies) f['Z' + z.id] = [ZT.indexOf(z.type), Math.round(z.x), Math.round(z.y), z.f, Math.round(z.ang * 20) / 20 + 0, Math.round(z.hp), z.maxhp, ZS.indexOf(z.state),
    TIER.indexOf(z.tier), (z.hasLegs ? 1 : 0) | (z.crawling ? 2 : 0) | (z.flank ? 4 : 0), q1(z.dieT), z.variant, q1(z.hitT), q1(z.swipe), z.r, z.win];
  const live = new Set<number>();
  for (const b of w.bullets) {
    let o = cache.bul.get(b.id); if (!o) { o = [q1(b.x), q1(b.y), w.tick]; cache.bul.set(b.id, o); }
    live.add(b.id);
    f['B' + b.id] = [o[0], o[1], b.f, Math.round(b.vx), Math.round(b.vy), b.up ? 1 : 0, o[2]];
  }
  for (const id of cache.bul.keys()) if (!live.has(id)) cache.bul.delete(id);
  for (const n of w.nades) f['N' + n.id] = [q1(n.x), q1(n.y), q1(n.z), n.f, q1(n.fuse), n.owner, n.kind === 'chimp' ? (n.lure ? 2 : 1) : n.kind === 'bolt' ? (n.lure ? 4 : 3) : 0];
  for (const m of w.mines) f['M' + m.id] = [q1(m.x), q1(m.y), m.f, q2(m.ang), m.owner];
  for (const d of w.drops) f['D' + d.id] = [d.type, q1(d.x), q1(d.y), d.f, q1(d.t)];
  return f;
}

const same = (a: any, b: any) => a === b || (typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));
const flatArr = (a: any) => Array.isArray(a) && a.every(v => typeof v !== 'object' || v === null);

export function diff(base: Flat | null, cur: Flat, s: number, b: number): Delta {
  const set: Flat = {}, pat: Flat = {}, del: string[] = [];
  let np = 0;
  for (const k in cur) {
    const o = base ? base[k] : undefined, v = cur[k];
    if (o === undefined) { set[k] = v; continue; }
    if (same(o, v)) continue;
    // same-length flat arrays: send only the slots that changed when that is smaller
    if (flatArr(o) && flatArr(v) && o.length === v.length) {
      const ch: any[] = [];
      for (let i = 0; i < v.length; i++) if (o[i] !== v[i]) ch.push(i, v[i]);
      if (ch.length < v.length) { pat[k] = ch; np++; continue; }
    }
    set[k] = v;
  }
  if (base) for (const k in base) if (!(k in cur)) del.push(k);
  const d: Delta = { s, b: base ? b : -1, set };
  if (np) d.pat = pat;
  if (del.length) d.del = del;
  return d;
}

export function applyDelta(base: Flat | null, d: Delta): Flat {
  const out: Flat = d.b >= 0 && base ? { ...base } : {};
  if (d.del) for (const k of d.del) delete out[k];
  if (d.pat) for (const k in d.pat) {
    const a = out[k] ? out[k].slice() : [], ch = d.pat[k];
    for (let i = 0; i < ch.length; i += 2) a[ch[i]] = ch[i + 1];
    out[k] = a;
  }
  Object.assign(out, d.set);
  return out;
}

/** Write a flat snapshot into a client's mirror world (render state only; the host owns the rules). */
export function writeWorld(w: World, f: Flat, mkPlayer?: (id: number) => Player) {
  const g = f.g; if (!g) return;
  // drop-in: the host added players since this mirror was built
  if (mkPlayer) while (f['p' + w.players.length] && w.players.length < 4) w.players.push(mkPlayer(w.players.length));
  w.tick = g[0]; w.time = g[0] / 30; w.round = g[1]; w.roundState = g[2] ? 'active' : 'break'; w.breakT = g[3]; w.power = !!g[4];
  w.mode = g[5] ? 'over' : 'play'; w.special = !!g[6]; w.toSpawn = g[7]; w.spawned = g[8]; w.feelDone = !!g[9]; w.eggDone = !!g[10]; w.inPap = !!g[11]; w.boxMoved = !!g[12];
  [w.fx.twice, w.fx.onetap, w.fx.firesale] = f.fx;
  for (let i = 0; i < w.doorsOpen.length; i++) w.doorsOpen[i] = f.doors[i] === '1';
  for (let i = 0; i < w.boards.length; i++) w.boards[i] = +f.boards[i] || 0;
  const c = f.crate, cr = w.crate; [cr.station, cr.state, cr.t, cr.weapon, cr.icon, cr.owner, cr.uses, cr.hintF, cr.hintX, cr.hintY, cr.tick, cr.moves] = c;
  if (f.win) for (let i = 0; i < w.winActive.length; i++) w.winActive[i] = f.win[i] === '1';
  if (f.pt) { w.papThreatT = f.pt[0]; w.tele.hold = f.pt[1]; }
  f.traps.forEach((t: number[], i: number) => { if (w.traps[i]) { w.traps[i].on = !!t[0]; w.traps[i].t = t[1]; w.traps[i].cd = t[2]; } });
  w.tele.phase = f.tele[0]; w.tele.t = f.tele[1]; w.tele.owner = f.tele[2]; w.tele.pads = f.tele[3] || 0;
  w.feels.forEach((e, i) => (e.on = f.feels[i] === '1'));
  w.eggs.forEach((e, i) => (e.on = f.eggs[i] === '1'));
  w.gases = f.gases.map((a: number[]) => ({ x: a[0], y: a[1], f: a[2], t: a[3], r: a[4] }));
  for (const p of w.players) {
    const a = f['p' + p.id], b = f['pw' + p.id]; if (!a) continue;
    [p.x, p.y, p.f, p.ang] = a; p.hp = a[4]; p.downed = !!a[5]; p.out = !!a[6]; p.inv = a[7]; p.reloadT = a[8]; p.firedT = a[9]; p.moving = !!a[10]; p.cur = a[11];
    p.points = a[12]; p.score = a[13]; p.kills = a[14]; p.nadeArmed = !!a[15]; p.cookT = a[16]; p.bleedT = a[17]; p.reviveT = a[18]; p.selfRevive = !!a[19];
    p.nades = a[20]; p.claymores = a[21]; p.repT = a[22]; p.downT = a[23]; p.vx = a[24] || 0; p.vy = a[25] || 0; p.shockT = a[26] || 0; p.gone = !!a[27];
    if (b) {
      p.name = b[0]; p.maxhp = b[1]; p.weapons = b[2].map((s: any[]) => ({ id: s[0], up: !!s[1], mag: s[2], res: s[3], upT: s[4] }));
      p.perks = {}; for (const k of (b[3] as string).split(',')) if (k) p.perks[k] = 1;
      p.clayOwned = !!b[4]; p.howie = !!b[5]; p.nadeKind = b[6]; if (typeof b[7] === 'number' && b[7] >= 0) p.crew = b[7];
    }
  }
  const byId = new Map(w.zombies.map(z => [z.id, z]));
  const zs: Zombie[] = [];
  for (const k in f) if (k[0] === 'Z') {
    const id = +k.slice(1), a = f[k];
    const z = byId.get(id) || ({ id, vx: 0, vy: 0, speed: 0, dmg: 0, pts: 0, pressure: 0, tear: 0, tearT: 0, attackT: 0, stuckT: 0, jitterT: 0, jx: 0, jy: 0, kx: 0, ky: 0, lastX: 0, lastY: 0, spedUp: false } as unknown as Zombie);
    z.type = ZT[a[0]]; z.x = a[1]; z.y = a[2]; z.f = a[3]; z.ang = a[4]; z.hp = a[5]; z.maxhp = a[6]; z.state = ZS[a[7]]; z.tier = TIER[a[8]];
    z.hasLegs = !!(a[9] & 1); z.crawling = !!(a[9] & 2); z.flank = !!(a[9] & 4); z.dieT = a[10]; z.variant = a[11]; z.hitT = a[12]; z.swipe = a[13]; z.r = a[14]; z.win = a[15];
    zs.push(z);
  }
  w.zombies = zs;
  w.bullets = []; w.nades = []; w.mines = []; w.drops = [];
  for (const k in f) {
    const a = f[k], id = +k.slice(1);
    if (k[0] === 'B') { const age = Math.max(0, w.tick - a[6]) / 30; w.bullets.push({ id, owner: -1, x: a[0] + a[3] * age, y: a[1] + a[4] * age, f: a[2], vx: a[3], vy: a[4], up: !!a[5], dmg: 0, pierce: 0, splash: 0, life: 1, hits: [] } as Bullet); }
    else if (k[0] === 'N') w.nades.push({ id, x: a[0], y: a[1], z: a[2], f: a[3], fuse: a[4], kind: a[6] >= 3 ? 'bolt' : a[6] ? 'chimp' : 'sticky', lure: a[6] === 2 || a[6] === 4, owner: a[5], vx: 0, vy: 0, vz: 0, rest: true, stuck: -1 } as Nade);
    else if (k[0] === 'M') w.mines.push({ id, x: a[0], y: a[1], f: a[2], ang: a[3], owner: a[4], t: 0, beep: false } as Mine);
    else if (k[0] === 'D') w.drops.push({ id, type: a[0], x: a[1], y: a[2], f: a[3], t: a[4] } as Drop);
  }
}

export const bytes = (o: unknown) => JSON.stringify(o).length;
export type { Player };
