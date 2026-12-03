/* Built-in gun roster. Firearm names are real-world model names. Wonder weapons
   and Pack-a-Lunch titles are obvious spoofs (Ray Gum, Thunder Gunk, Wunderwaffle…).
   Nothing here uses another game's title, official upgraded name, logo, or art. */
import { WeaponDef } from './data';
import catalog from '../data/weapons.json';

export const PRESET_GUNS: Record<string, WeaponDef> = { ...(catalog as any).guns };

/** Older ids still load in saved maps and tests. */
const ALIASES: Record<string, string> = {
  popper: 'm1911', longtom: 'm14', buzzline: 'mp5k', barndoor: 'olympia',
  rivet: 'commando', hailstorm: 'rpk', sizzler: 'raygum', thumper: 'china_lake', handcannon: 'python',
  sunsplitter: 'raygum', gale_horn: 'thundergunk', storm_coil: 'wunderwaffle', ice_bore: 'winters_growl'
};

export const WEAPONS: Record<string, WeaponDef> = { ...PRESET_GUNS };
for (const [old, id] of Object.entries(ALIASES)) if (PRESET_GUNS[id]) WEAPONS[old] = { ...PRESET_GUNS[id] };

export const WEAPON_IDS = Object.keys(PRESET_GUNS);
export const START_WEAPON = 'm1911';

export function mergeGuns(custom?: Record<string, WeaponDef> | null): Record<string, WeaponDef> {
  return { ...WEAPONS, ...(custom || {}) };
}

export const GUN_GROUPS: { title: string; ids: string[] }[] = [
  { title: 'Pistols', ids: ['m1911', 'python', 'cz75'] },
  { title: 'Rifles', ids: ['m14', 'm16', 'commando', 'famas', 'aug', 'galil', 'fnfal', 'g11', 'enfield'] },
  { title: 'SMGs', ids: ['mp5k', 'ak74u', 'mpl', 'pm63', 'spectre', 'kiparis'] },
  { title: 'Shotguns', ids: ['olympia', 'stakeout', 'spas12', 'hs10'] },
  { title: 'Machine guns', ids: ['hk21', 'rpk', 'stoner63'] },
  { title: 'Rifles, long', ids: ['dragunov', 'l96a1'] },
  { title: 'Special', ids: ['china_lake', 'm72_law', 'crossbow', 'ballistic_knife'] },
  { title: 'Wonder weapons', ids: ['raygum', 'thundergunk', 'wunderwaffle', 'winters_growl'] }
];

export function defaultBoxWeights(guns: Record<string, WeaponDef> = WEAPONS): Record<string, number> {
  const w: Record<string, number> = {};
  for (const id of Object.keys(guns)) {
    const d = guns[id];
    if (d.weight != null) w[id] = d.weight;
    else w[id] = d.crate ? 8 : (d.cost ? 6 : 0);
  }
  return w;
}

export function parseGun(raw: any, fallbackId: string): WeaponDef | null {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || fallbackId);
  const num = (v: any, d: number) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
  const mode = raw.mode === 'semi' || raw.mode === 'burst' || raw.mode === 'auto' ? raw.mode : 'auto';
  const d: WeaponDef = {
    name, up: String(raw.up || (name + ' Mk II')),
    dmg: num(raw.dmg, 40), rate: num(raw.rate, 6), mag: Math.max(1, num(raw.mag, 8) | 0),
    reserve: Math.max(0, num(raw.reserve, 80) | 0), reload: Math.max(0.2, num(raw.reload, 1.8)),
    spread: Math.max(0, num(raw.spread, 0.05)), speed: Math.max(100, num(raw.speed, 1300)),
    pierce: Math.max(0, num(raw.pierce, 0) | 0), snd: (raw.snd === 'smg' || raw.snd === 'rifle' || raw.snd === 'shotgun' || raw.snd === 'lmg' || raw.snd === 'zap' || raw.snd === 'boom') ? raw.snd : 'pistol',
    mode, move: num(raw.move, 1), weight: Math.max(0, num(raw.weight, 8))
  };
  if (raw.cost != null) d.cost = Math.max(0, num(raw.cost, 0) | 0);
  if (raw.crate) d.crate = true;
  if (raw.pellets) d.pellets = Math.max(1, num(raw.pellets, 1) | 0);
  if (raw.splash) d.splash = num(raw.splash, 0);
  if (raw.life) d.life = num(raw.life, 0.8);
  if (raw.burst) d.burst = Math.max(2, num(raw.burst, 3) | 0);
  if (raw.knockback) d.knockback = num(raw.knockback, 0);
  if (raw.chain) d.chain = Math.max(0, num(raw.chain, 0) | 0);
  if (raw.range) d.range = num(raw.range, 0);
  if (raw.head) d.head = num(raw.head, 1);
  if (raw.reloadEmpty) d.reloadEmpty = Math.max(0.2, num(raw.reloadEmpty, d.reload));
  if (raw.reloadPerShell) d.reloadPerShell = Math.max(0.05, num(raw.reloadPerShell, 0.5));
  if (raw.reloadShells) d.reloadShells = Math.max(1, num(raw.reloadShells, 1) | 0);
  if (typeof raw.sprite === 'string') d.sprite = raw.sprite;
  if (raw.upStats && typeof raw.upStats === 'object') d.upStats = raw.upStats;
  return d;
}

export function blankGun(id: string): WeaponDef {
  return { name: id, up: id + ' Mk II', dmg: 50, rate: 6, mag: 12, reserve: 120, reload: 1.8, spread: 0.05, speed: 1300, pierce: 0, snd: 'pistol', crate: true, mode: 'auto', move: 1, weight: 8 };
}

export function gunIdFromName(name: string, used: Record<string, unknown>): string {
  let base = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'gun';
  let id = base, n = 2;
  while (used[id]) { id = base + '_' + n; n++; }
  return id;
}
