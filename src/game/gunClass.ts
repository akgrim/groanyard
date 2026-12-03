/* Gun class by id (no Phaser, usable in tests). */
import { WeaponDef } from '../sim';
import { GUN_GROUPS } from '../sim/weapons';

export type GunClass = 'pistol' | 'smg' | 'rifle' | 'shotgun' | 'lmg' | 'sniper' | 'launcher' | 'wonder' | 'special';

const GROUP_CLASS: Record<string, GunClass> = {
  Pistols: 'pistol', Rifles: 'rifle', SMGs: 'smg', Shotguns: 'shotgun',
  'Machine guns': 'lmg', 'Rifles, long': 'sniper', Special: 'special', 'Wonder weapons': 'wonder'
};

export function gunClass(id: string, def?: WeaponDef | null): GunClass {
  if (id === 'china_lake' || id === 'm72_law') return 'launcher';
  for (const g of GUN_GROUPS) if (g.ids.includes(id) && GROUP_CLASS[g.title]) return GROUP_CLASS[g.title];
  const snd = def?.snd;
  if (snd === 'pistol') return 'pistol';
  if (snd === 'smg') return 'smg';
  if (snd === 'shotgun') return 'shotgun';
  if (snd === 'lmg') return 'lmg';
  if (snd === 'boom') return 'launcher';
  if (snd === 'zap') return 'wonder';
  if (snd === 'rifle') return 'rifle';
  if ((def?.pellets || 1) > 1) return 'shotgun';
  return 'rifle';
}

export const GUN_CLASSES: GunClass[] = ['pistol', 'smg', 'rifle', 'shotgun', 'lmg', 'sniper', 'launcher', 'wonder', 'special'];
