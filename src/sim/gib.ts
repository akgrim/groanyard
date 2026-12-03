/* BO1 / T5 gib → crawler rules from _zombiemode_spawner.gsc and community code-reads.
   See src/data/SOURCES.md. Living crawler conversion is explosive-only; it is not a roll on every blast. */

import { Zombie } from './types';

export type GibRef = 'guts' | 'right_arm' | 'left_arm' | 'right_leg' | 'left_leg' | 'no_legs';

/** zombie_should_gib: damage_percent = amount / (amount + health_after) * 100; false if < 10.
    prev_health is clamped to at least 1. Health is measured after the hit is applied. */
export function shouldGib(amount: number, hpAfter: number): boolean {
  let prev = amount + hpAfter;
  if (prev <= 0) prev = 1;
  return (amount / prev) * 100 >= 10;
}

export function canBecomeCrawler(z: Zombie): boolean {
  if (z.hp <= 0) return false;
  if (z.crawling || !z.hasLegs) return false;
  if (z.type === 'brute' || z.type === 'skitter' || z.type === 'gremlin') return false;
  return true;
}

/** 2D stand-in for derive_damage_refs(): pick the closest body tag to the blast point.
    Local +x is facing (east in art space), +y is the zombie's left. */
export function closestGibTags(z: { x: number; y: number; ang: number; r: number }, bx: number, by: number): string {
  const c = Math.cos(z.ang), s = Math.sin(z.ang), sc = z.r || 13;
  const tags: [string, number, number][] = [
    ['J_SpineLower', 0, 0],
    ['J_SpineUpper', 0.15, 0],
    ['J_Spine4', 0.28, 0],
    ['J_Shoulder_LE', 0.12, 0.55],
    ['J_Elbow_LE', 0.06, 0.82],
    ['J_Wrist_LE', 0, 1.05],
    ['J_Shoulder_RI', 0.12, -0.55],
    ['J_Elbow_RI', 0.06, -0.82],
    ['J_Wrist_RI', 0, -1.05],
    ['J_Hip_LE', -0.28, 0.32],
    ['J_Knee_LE', -0.52, 0.38],
    ['J_Ankle_LE', -0.78, 0.32],
    ['J_Hip_RI', -0.28, -0.32],
    ['J_Knee_RI', -0.52, -0.38],
    ['J_Ankle_RI', -0.78, -0.32]
  ];
  let best = tags[0][0], bestD = Infinity;
  for (const [name, lx, ly] of tags) {
    const wx = z.x + (lx * c - ly * s) * sc, wy = z.y + (lx * s + ly * c) * sc;
    const d = (wx - bx) * (wx - bx) + (wy - by) * (wy - by);
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
}

/** refs from derive_damage_refs for the closest tag. Legs get [that_leg, no_legs] equally. */
export function refsForTag(tag: string): GibRef[] {
  if (tag === 'J_SpineLower' || tag === 'J_SpineUpper' || tag === 'J_Spine4') return ['guts', 'right_arm'];
  if (tag.endsWith('_LE') && tag.startsWith('J_S') || tag === 'J_Elbow_LE' || tag === 'J_Wrist_LE' || tag === 'J_Shoulder_LE') return ['left_arm'];
  if (tag === 'J_Elbow_RI' || tag === 'J_Wrist_RI' || tag === 'J_Shoulder_RI') return ['right_arm'];
  if (tag === 'J_Hip_LE' || tag === 'J_Knee_LE' || tag === 'J_Ankle_LE') return ['left_leg', 'no_legs'];
  if (tag === 'J_Hip_RI' || tag === 'J_Knee_RI' || tag === 'J_Ankle_RI') return ['right_leg', 'no_legs'];
  return ['guts'];
}

export function isLegGib(ref: GibRef): boolean {
  return ref === 'no_legs' || ref === 'right_leg' || ref === 'left_leg';
}

/** If this explosive hit should convert a living zombie to a crawler, return the gib ref; else null.
    pick is 0..n-1 from get_random(refs). */
export function explosiveCrawlerRef(z: Zombie, amount: number, hpAfter: number, bx: number, by: number, pick: (n: number) => number): GibRef | null {
  if (!shouldGib(amount, hpAfter)) return null;
  if (hpAfter <= 0) return null;
  if (!canBecomeCrawler({ ...z, hp: hpAfter })) return null;
  const refs = refsForTag(closestGibTags(z, bx, by));
  const ref = refs[Math.abs(pick(refs.length)) % refs.length];
  return isLegGib(ref) ? ref : null;
}

export const CRAWL_RADIUS = 8;
