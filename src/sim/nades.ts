/* BO1-style frag grenades. Ammo award and extra splash damage come from T5 _zombiemode.gsc.
   Fuse, weapon damage band, and controls are documented in SOURCES.md. */

export const NADE = {
  max: 4,
  /** Seconds. Weapon fuse is not in the leaked GSC (it lives in the weapon GDT). Community / design: ~3s. */
  fuse: 3,
  /** Mid of the 160–250 “usual grenade damage” band in animscripts/zombie_death.gsc get_gib_ref(). */
  damage: 225,
  /** Splash radius in game units (top-down scale; not a 1:1 Treyarch unit). */
  splash: 100,
  /** zombie_damage() extra: DoDamage(level.round_number + randomintrange(100, 200)). max is exclusive. */
  extraMin: 100,
  extraMax: 200,
  throwSpeed: 220,
  throwSpeedMin: 90,
  gravity: 520,
  tossVz: 210
};

/** award_grenades_for_survivors() at the start of every round, including round 1.
    0 → 2, 1 → 3, 2+ → 4 (max). Equivalent to “+2 per new round, cap 4”. */
export function awardGrenades(current: number, max = NADE.max): number {
  const frac = current / max;
  if (frac < 0.25) return 2;
  if (frac < 0.5) return 3;
  return max;
}

export function nadeExtraDamage(round: number, randInt: (n: number) => number): number {
  return round + NADE.extraMin + randInt(NADE.extraMax - NADE.extraMin);
}

/** Falloff: full damage at the centre, 50% at the splash edge (matches the existing launcher explode curve). */
export function splashScale(dist: number, radius: number, bodyR: number): number {
  const reach = radius + bodyR;
  if (dist >= reach) return 0;
  return 1 - 0.5 * dist / reach;
}

/** Cling-tex (Semtex spoof) is THE lethal grenade now: it replaces the frag in every slot (start, per-round refill,
 *  Max Ammo, wall-buy, button). BO1 Semtex: sticks on contact, fixed 2 s fuse that starts when it sticks, cannot be cooked,
 *  max 4 carried like every BO1 lethal. Damage and splash scale exactly like the BO1 lethal (see SOURCES.md). */
export const STICKY = {
  name: 'Cling-tex',
  cost: 500,
  max: NADE.max,
  /** seconds from sticking to the bang (fixed, no cooking) */
  fuse: 2,
  damage: NADE.damage,
  splash: NADE.splash
};

/** _zombiemode_claymore.gsc */
export const CLAY = {
  name: 'Claymore',
  cost: 1000,
  ammo: 2,
  /** detonateRadius */
  radius: 96,
  /** level.claymore_detectionMinDist */
  minDist: 20,
  /** cos(70°) half-angle of the trigger cone */
  detectionDot: Math.cos(70 * Math.PI / 180),
  /** wait 0.4 then detonate */
  beep: 0.4,
  damage: 500,
  splash: 110
};

/** AO (Artur, Dec 4): "Clangin' Chimp", our parody of BO1's tactical monkey bomb. From the box you get 3. Thrown with
 *  NADE (it takes priority over grenades while you hold any). It lands, clangs its cymbals for `fuse` s while every
 *  zombie on its floor walks to it instead of the players, then blows up big. */
export const CHIMP = { id: 'chimp', name: "Clangin' Chimp", per: 3, fuse: 8, splash: 170, damage: 1e7 };

/** AP: BO1-style explosive crossbow bolt: it sticks in what it hits and blows after `fuse` s. Pack-a-Punched
 *  ("Mk II") bolts also act like a chimp: every zombie on that floor goes to the bolt until it blows. */
export const BOLT = { fuse: 2, upFuse: 4, splash: 90, upSplash: 130, damage: 500, upDamage: 1500 };
