/* BO1 / T5 zombie move-speed tiers, from the public T5 script dump (plutoniummod/t5-scripts).
   See src/data/SOURCES.md. Do not invent extra tiers (no separate "jog" var). */

import type { SpeedTier } from './types';

/** `level.zombie_move_speed` used by set_run_speed during this round.
    Init is 1; at the end of round N (before increment) it becomes N * 8.
    So round 1 uses 1, and round R>=2 uses (R-1)*8. */
export function moveSpeedBase(round: number): number {
  return round <= 1 ? 1 : (round - 1) * 8;
}

/** Treyarch `randomintrange(min, max)` is [min, max): walk anims use randomintrange(1, 8) for walk1–walk7. */
export function rollSpeedRoll(round: number, randInt35: number): number {
  const r = randInt35 | 0;
  const roll = ((r % 35) + 35) % 35;
  return moveSpeedBase(round) + roll;
}

/** set_run_speed() in ZM/Common/maps/_zombiemode_spawner.gsc:
    rand = randomintrange(level.zombie_move_speed, level.zombie_move_speed + 35);
    <= 35 walk, <= 70 run, else sprint. */
export function tierFromRoll(rand: number): SpeedTier {
  if (rand <= 35) return 'walk';
  if (rand <= 70) return 'run';
  return 'sprint';
}

export function rollSpeedTier(round: number, randInt: (n: number) => number): SpeedTier {
  return tierFromRoll(rollSpeedRoll(round, randInt(35)));
}

export function speedTierChances(round: number): { walk: number; run: number; sprint: number; base: number } {
  const base = moveSpeedBase(round);
  let walk = 0, run = 0, sprint = 0;
  for (let r = base; r < base + 35; r++) {
    const t = tierFromRoll(r);
    if (t === 'walk') walk++;
    else if (t === 'run') run++;
    else sprint++;
  }
  return { walk: walk / 35, run: run / 35, sprint: sprint / 35, base };
}

/** Rounds 4–9 start a zombie_speed_up thread (started if round < 10, returns if round <= 3). */
export function lastZombieSprintRound(round: number): boolean {
  return round > 3 && round < 10;
}
