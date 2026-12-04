/* BO1-style melee. Base knife values follow community/wiki Zombies melee
   (150 damage, ~0.55s recovery, short lunge). The Howie Knife is a spoof of the
   Bowie knife wall-buy: 3000 points, 1000 damage (one-hit through round 9 / 950 HP,
   two hits on round 10 / 1045 HP), slightly faster swing. See SOURCES.md. */

export const KNIFE = {
  name: 'Knife',
  damage: 150,
  /** Recovery after a swing, seconds. */
  cooldown: 0.55,
  /** Reach without a lunge, game units. */
  range: 34,
  /** Extra reach when the phone tap-swipe (or a dedicated lunge) is used. */
  lungeRange: 50,
  /** How far the player is pushed toward the target. */
  lunge: 20,
  /** Half-angle of aim-assist, degrees. */
  assistDeg: 55
};

export const HOWIE = {
  name: 'Howie Knife',
  cost: 3000,
  damage: 1000,
  cooldown: 0.40,
  range: 46,
  lungeRange: 62,
  lunge: 24
};

/** AJ (Artur, Dec 4): BO1 values from the t5 scripts / weapon files: the knife always does a flat 150
 *  (round 1 = 1 hit, round 2 = 2, round 5 = 4, round 10 = 7 ...), the Howie Knife a flat 1000.
 *  Zombie health (bo1SpawnHealth) is what scales, not the knife. Replaces the Dec 3 hits = round rule. */
export function knifeDamage(_maxhp: number, _round: number, howie = false) { return howie ? HOWIE.damage : KNIFE.damage; }
