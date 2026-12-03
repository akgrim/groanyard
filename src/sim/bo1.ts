/* BO1 / T5 round math, ported line by line from the public T5 script dump (plutoniummod/t5-scripts):
   ZM/Common/maps/_zombiemode.gsc (round_spawning, default_max_zombie_func, round_think, ai_calculate_health),
   _zombiemode_blockers.gsc (rebuild_barrier_reward) and _zombiemode_score.gsc (player_reduce_points).
   Pure functions so tests can pin every value. See src/data/SOURCES.md "BO1 game flow". */

export const MAX_AI = 24;          // zombie_max_ai, also zombie_ai_limit (alive at once)
export const AI_PER_PLAYER = 6;    // zombie_ai_per_player

/** round_spawning(): level.zombie_total for a normal round. No upper cap in BO1. */
export function bo1RoundCount(round: number, players: number): number {
  const r = Math.max(1, round | 0), n = Math.max(1, players | 0);
  let max = MAX_AI;
  let mult = r / 5;
  if (mult < 1) mult = 1;
  if (r >= 10) mult *= r * 0.15;
  if (n === 1) max += Math.trunc((0.5 * AI_PER_PLAYER) * mult);
  else max += Math.trunc(((n - 1) * AI_PER_PLAYER) * mult);
  // default_max_zombie_func(): early-round throttle
  if (r < 2) return Math.trunc(max * 0.25);
  if (r < 3) return Math.trunc(max * 0.3);
  if (r < 4) return Math.trunc(max * 0.5);
  if (r < 5) return Math.trunc(max * 0.7);
  if (r < 6) return Math.trunc(max * 0.9);
  return max;
}

const delayCache: number[] = [2.0];
/** zombie_spawn_delay during round R. Starts 2.0; at the end of each round: if > 0.08 then *0.95, else if < 0.08 then 0.08.
    (So it dips just under 0.08 for one round, then snaps to 0.08.) */
export function bo1SpawnDelay(round: number): number {
  const r = Math.max(1, round | 0);
  while (delayCache.length < r) {
    const t = delayCache[delayCache.length - 1];
    delayCache.push(t > 0.08 ? t * 0.95 : (t < 0.08 ? 0.08 : t));
  }
  return delayCache[r - 1];
}

const hpCache: number[] = [150];
/** ai_calculate_health(): 150, +100 per round through round 9, then hp += int(hp * 0.1) from round 10. Never capped.
    The script truncates every round, so values sit a little under the usual floor(950 * 1.1^n) tables (round 20: 2701, not 2710).
    GSC ints are 32-bit: the sum wraps negative at round 163 (the famous "health breaks" round); spawnHealth() turns that into 1 HP. */
export function bo1ZombieHealth(round: number): number {
  const r = Math.max(1, round | 0);
  while (hpCache.length < r) {
    const i = hpCache.length + 1, h = hpCache[hpCache.length - 1];
    hpCache.push(i >= 10 ? (h + Math.trunc(h * 0.1)) | 0 : Math.trunc(h + 100) | 0);
  }
  return hpCache[r - 1];
}

/** Health a zombie actually spawns with: a wrapped (<= 0) value becomes 1, so every hit kills (BO1 round 163+). */
export function bo1SpawnHealth(round: number): number { const h = bo1ZombieHealth(round); return h > 0 ? h : 1; }

/** round_think(): rebuild_barrier_cap_per_round = min(50 * round, 500). */
export function bo1BarrierCap(round: number): number {
  return Math.min(50 * Math.max(1, round | 0), 500);
}
/** rebuild_barrier_reward: the reward counter goes up BEFORE the check `reward < cap`, so the last board of each cap
    never pays (the off-by-10 bug): real earnings are 40, 90, 140 ... 490 per round. Returns [newReward, pays]. */
export function bo1BoardPays(reward: number, round: number, cost = 10): [number, boolean] {
  const next = reward + cost;
  return [next, next < bo1BarrierCap(round)];
}
/** Most a player can earn from boards in a round (before Double Points). */
export function bo1BoardEarnMax(round: number, cost = 10): number {
  let reward = 0, earned = 0;
  for (;;) { const [n, pays] = bo1BoardPays(reward, round, cost); if (!pays) return earned; reward = n; earned += cost; }
}

export function roundUpToTen(x: number): number {
  const v = Math.trunc(x);
  return v % 10 === 0 ? v : v - (v % 10) + 10;
}
/** player_reduce_points(): points lost = round_up_to_ten(int(score * percent)), never below 0. */
export function bo1PenaltyLoss(score: number, percent: number): number {
  return Math.min(Math.max(0, score), roundUpToTen(Math.trunc(score * percent)));
}
export const PENALTY_DOWNED = 0.05;     // penalty_downed (the reviver gets it back)
export const PENALTY_NO_REVIVE = 0.10;  // penalty_no_revive, each teammate when someone bleeds out
export const PENALTY_DIED = 0.25;       // penalty_died: table value (mp/zombiemode.csv); script default is 0.0
export const BLEEDOUT_SECONDS = 45;     // SetDvar("player_lastStandBleedoutTime", "45")
export const REVIVE_SECONDS = 3;        // revive_do_revive: reviveTime = 3 (Quick Revive halves)
export const RESPAWN_MIN_POINTS = 1500; // spectators_respawn: after round 6 a respawning player with < 1500 gets 1500
export const RESPAWN_MIN_FROM_ROUND = 7;

/** Starting points for a game that begins on round `startRound` (BO1 custom start: 500 per round). */
export function bo1StartPoints(startRound = 1): number { return 500 * Math.max(1, startRound | 0); }

/** Co-op "team points" (45 / 35 / 30) exist as zombie_vars in T5, but add_to_team_score() is an empty function and
    set_team_score_hud() is commented "MM (3/10/10) Disable team points", so BO1 never pays them. Kept at 0 here. */
export const TEAM_KILL_POINTS = 0;
