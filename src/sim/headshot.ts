/* Top-down play cannot aim at heads, so a headshot is a per-hit chance by weapon class.
   Chances are tuned so precision guns (snipers, semi pistols/rifles) land more heads,
   matching the BO1 feel of aiming for the head without inventing a hit-scan skull box.
   See SOURCES.md. */

export type HeadClass = 'pistol' | 'smg' | 'ar' | 'lmg' | 'shotgun' | 'sniper' | 'launcher' | 'wonder' | 'special';

/** Chance a given pellet/bullet is treated as a headshot. */
export const HEAD_CHANCE: Record<HeadClass, number> = {
  sniper: 0.48,
  pistol: 0.30,
  ar: 0.22,
  smg: 0.18,
  lmg: 0.14,
  shotgun: 0.08,
  launcher: 0,
  wonder: 0.08,
  special: 0.16
};

const SNIPER = new Set(['dragunov', 'l96a1']);
const AR = new Set(['m14', 'm16', 'commando', 'famas', 'aug', 'galil', 'fnfal', 'g11', 'enfield']);
const SMG = new Set(['mp5k', 'ak74u', 'mpl', 'pm63', 'spectre', 'kiparis', 'mp40']);
const LMG = new Set(['hk21', 'rpk', 'stoner63']);
const SHOT = new Set(['olympia', 'stakeout', 'spas12', 'hs10']);
const PISTOL = new Set(['m1911', 'python', 'cz75']);
const LAUNCH = new Set(['china_lake', 'm72_law']);
const WONDER = new Set(['raygum', 'thundergunk', 'wunderwaffle', 'winters_growl']);
const SPECIAL = new Set(['crossbow', 'ballistic_knife']);
const SEMI = new Set(['m1911', 'python', 'm14', 'fnfal', 'dragunov', 'l96a1']);

export function weaponHeadClass(id: string, pellets = 1, snd = ''): HeadClass {
  if (SNIPER.has(id)) return 'sniper';
  if (SHOT.has(id) || pellets > 1) return 'shotgun';
  if (LAUNCH.has(id) || snd === 'boom') return 'launcher';
  if (WONDER.has(id) || snd === 'zap') return 'wonder';
  if (SPECIAL.has(id)) return 'special';
  if (LMG.has(id) || snd === 'lmg') return 'lmg';
  if (SMG.has(id) || snd === 'smg') return 'smg';
  if (AR.has(id)) return 'ar';
  if (PISTOL.has(id) || snd === 'pistol') return 'pistol';
  if (snd === 'rifle') return 'ar';
  return 'ar';
}

export function headChance(id: string, pellets = 1, snd = '', mode?: string): number {
  const cls = weaponHeadClass(id, pellets, snd);
  let c = HEAD_CHANCE[cls];
  // Semi-auto precision weapons are easier to "aim" — a small bump.
  if (mode === 'semi' || SEMI.has(id)) c = Math.min(0.55, c + (cls === 'sniper' ? 0 : 0.08));
  return c;
}

export function rollHeadshot(chance: number, rand01: number): boolean {
  return chance > 0 && rand01 < chance;
}
