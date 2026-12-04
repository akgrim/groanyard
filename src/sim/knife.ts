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

/** Artur's rule (Dec 3, 9 PM): the base knife kills a full-health zombie in exactly `round` hits
 *  (round 1: one hit, round 5: five hits), so damage = health / round, rounded up. */
export function knifeDamage(maxhp: number, round: number) { return Math.ceil(maxhp / Math.max(1, round)); }
