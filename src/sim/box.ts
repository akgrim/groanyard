/* Mystery box (Mystery Box) rules: weighted gun rolls and the teddy-bear move, all seeded. */
import { RngHolder, rand, pick } from './rng';
import { CRATE_COST, DEFAULT_TEDDY_CHANCE, DEFAULT_TEDDY_MIN, WeaponDef } from './data';
import { defaultBoxWeights } from './weapons';

export interface BoxSettings {
  cost: number;
  teddyMinUses: number;
  teddyChance: number;
  weights: Record<string, number>;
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
    weights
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
