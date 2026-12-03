/* Mystery box (Mystery Box) rules: weighted gun rolls and the teddy-bear move, all seeded. */
import { RngHolder, rand, pick } from './rng';
import { CRATE_COST, DEFAULT_TEDDY_CHANCE, DEFAULT_TEDDY_MIN, WeaponDef } from './data';
import { defaultBoxWeights } from './weapons';

export interface BoxSettings {
  cost: number;
  teddyMinUses: number;
  teddyChance: number;
  weights: Record<string, number>;
  /** Fixed box list (Kino rules); when empty the map's crate guns are used. */
  pool?: string[];
}

export function defaultBox(guns?: Record<string, WeaponDef>): BoxSettings {
  return { cost: CRATE_COST, teddyMinUses: DEFAULT_TEDDY_MIN, teddyChance: DEFAULT_TEDDY_CHANCE, weights: defaultBoxWeights(guns) };
}

export function parseBox(raw: any, guns?: Record<string, WeaponDef>): BoxSettings {
  const d = defaultBox(guns);
  if (!raw || typeof raw !== 'object') return d;
  const weights = { ...d.weights };
  if (raw.weights && typeof raw.weights === 'object') {
    for (const k of Object.keys(raw.weights)) weights[k] = Math.max(0, Math.min(100, +raw.weights[k] || 0));
  }
  return {
    cost: Math.max(0, Math.min(50000, raw.cost != null ? raw.cost | 0 : d.cost)),
    teddyMinUses: Math.max(0, Math.min(50, raw.teddyMinUses != null ? raw.teddyMinUses | 0 : d.teddyMinUses)),
    teddyChance: Math.max(0, Math.min(1, raw.teddyChance != null ? +raw.teddyChance : d.teddyChance)),
    weights,
    ...(Array.isArray(raw.pool) ? { pool: raw.pool.filter((x: unknown) => typeof x === 'string').slice(0, 80) } : {})
  };
}

export type BoxRoll = { type: 'gun'; id: string } | { type: 'teddy' };

/** One roll of the box. Teddy is only possible after `teddyMinUses` and when a move target exists. */
export function rollBox(h: RngHolder, cfg: BoxSettings, uses: number, gunIds: string[], canMove: boolean): BoxRoll {
  if (canMove && uses >= cfg.teddyMinUses && rand(h) < cfg.teddyChance) return { type: 'teddy' };
  const ids = gunIds.filter(id => (cfg.weights[id] ?? 0) > 0);
  const pool = ids.length ? ids : gunIds;
  const total = pool.reduce((s, id) => s + Math.max(0, cfg.weights[id] ?? 1), 0);
  if (total <= 0) return { type: 'gun', id: pool[0] };
  let t = rand(h) * total;
  for (const id of pool) { t -= Math.max(0, cfg.weights[id] ?? 1); if (t <= 0) return { type: 'gun', id }; }
  return { type: 'gun', id: pool[pool.length - 1] };
}

/** Another box location on the same map, never the current one. */
export function pickOtherBox(h: RngHolder, stations: { id: number }[], current: number): number {
  const rest = stations.filter(s => s.id !== current);
  if (!rest.length) return current;
  return pick(h, rest).id;
}

export const TEDDY_NAME = 'Teddy bear';

// ---------------- Kino der Toten (BO1) box rules ----------------
/* Pool: the Kino der Toten Mystery Box list (CoD wiki "Mystery Box/Weapons available", ZFRR and hXcHector Kino guides),
   using this game's ids; Ray Gum / Thunder Gunk are the Ray Gun / Thundergun spoofs. Not here, as in Kino: the M1911
   (start gun) and every Kino wall buy (Olympia, M14, MP5K, PM63, MPL, AK-74u, M16, Stakeout). The Cymbal Monkey
   is in Kino's box but this game has no monkey bomb, so it is left out. */
export const KINO_BOX_POOL = ['cz75', 'python', 'spectre', 'fnfal', 'g11', 'famas', 'aug', 'commando', 'galil', 'hs10', 'spas12',
  'dragunov', 'l96a1', 'rpk', 'hk21', 'ballistic_knife', 'crossbow', 'china_lake', 'm72_law', 'raygum', 'thundergunk'];
/** The Wonder Waffe spoof: never on a wall, only from the box, and only after the title-room lockers unlock it. */
export const WAFFE_ID = 'wunderwaffle';
export const WONDER_IDS = new Set(['raygum', 'thundergunk', 'wunderwaffle', 'winters_growl']);
/** "Only one player can have it" weapons (wiki): not offered while anyone holds one. */
export const LIMITED_IDS = new Set(['thundergunk', 'wunderwaffle', 'winters_growl', 'crossbow', 'ballistic_knife']);

/** Combined chance of a wonder weapon by round (data-mined BO1 box post, r/CODZombies u/LackingAGoodName, 2017):
 *  rounds 1-4: just one entry each like any gun; rounds 5-9: 15 %; rounds 10+: 20 %, split between the wonders on offer. */
export function wonderShare(round: number): number | null { return round >= 10 ? 0.2 : round >= 5 ? 0.15 : null; }

export interface PoolCtx { round: number; held: Set<string>; heldByAnyone: Set<string>; waffe: boolean; pool?: string[] }
/** Weighted entries the box can give right now. Every gun = 1 entry; wonder weapons are scaled to their round share. */
export function boxEntries(ctx: PoolCtx): { id: string; w: number }[] {
  const base = (ctx.pool || KINO_BOX_POOL).slice();
  if (ctx.waffe && !base.includes(WAFFE_ID)) base.push(WAFFE_ID);
  const ok = base.filter(id => (id !== WAFFE_ID || ctx.waffe) && !ctx.held.has(id) && !(LIMITED_IDS.has(id) && ctx.heldByAnyone.has(id)));
  const guns = ok.filter(id => !WONDER_IDS.has(id)), wonders = ok.filter(id => WONDER_IDS.has(id));
  const out = guns.map(id => ({ id, w: 1 }));
  const share = wonderShare(ctx.round);
  if (wonders.length) {
    if (share == null || !guns.length) for (const id of wonders) out.push({ id, w: 1 });
    else { const each = (share * guns.length) / (1 - share) / wonders.length; for (const id of wonders) out.push({ id, w: each }); }
  }
  return out;
}
export function pickEntry(h: RngHolder, entries: { id: string; w: number }[]): string | null {
  const total = entries.reduce((s, e) => s + e.w, 0); if (total <= 0) return null;
  let t = rand(h) * total;
  for (const e of entries) { t -= e.w; if (t <= 0) return e.id; }
  return entries[entries.length - 1].id;
}
/** BO1 treasure_chest_should_move: uses = pulls at this location (this one included), moves = times the box has moved.
 *  Pulls 1-3 never; 4-7 15 %; first location forced on pull 8; after a move 8-12 30 %, 13+ 50 %. Never during a Fire Sale. */
export function teddyChance(uses: number, moves: number): number {
  if (uses < 4) return 0;
  if (uses < 8) return 0.15;
  if (moves === 0) return 1;
  if (uses < 13) return 0.3;
  return 0.5;
}

