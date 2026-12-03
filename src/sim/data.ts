/* Groanyard world data: weapons, tonics (perks), power-up drops. All names are original.
   Change prices and numbers here. Round and horde balance lives in src/data/difficulty.json. */
import DIFF from '../data/difficulty.json';
import PRICES from '../data/prices.json';

export const D = DIFF;
export const CELL = 40;          // world units per map cell (same as the PocketOS version)
export const TICK_HZ = 30;       // simulation steps per second (fixed, for replays and future online play)
export const DT = 1 / TICK_HZ;

export type FireMode = 'semi' | 'auto' | 'burst';
export interface WeaponDef {
  name: string; up: string; dmg: number; rate: number; mag: number; reserve: number; reload: number;
  /** Empty-magazine reload, seconds, when it differs from a mid-mag reload. */
  reloadEmpty?: number;
  /** Pump/break-action: seconds per shell (or per group). */
  reloadPerShell?: number;
  /** Shells loaded per reloadPerShell tick (Raid loads 2). */
  reloadShells?: number;
  spread: number; speed: number; pierce: number; pellets?: number; life?: number; splash?: number;
  cost?: number; crate?: boolean; snd: string;
  mode?: FireMode; burst?: number; move?: number; weight?: number;
  sprite?: string; knockback?: number; chain?: number; range?: number; head?: number;
  /** BO1 hit-location multipliers (weapon file): chest = torso_upper, abdomen = torso_lower. Default 1. */
  chest?: number; abdomen?: number; neck?: number;
  /** Reserve ammo when the gun is first given (BO1 M1911 starts 8+32, Max Ammo fills to `reserve`). */
  startReserve?: number;
  /** Wonder weapon: kills any normal zombie on any round (BO1 Wunderwaffe DG-2, Thundergun). */
  wonderKill?: boolean;
  upStats?: Partial<WeaponDef>;
}
export const UPGRADE_COST = PRICES.packALunch;
export const UPGRADED_AMMO_COST = 4500;
export const CRATE_COST = PRICES.box;
export const CRATE_SPIN = 2.4;
export const CRATE_WAIT = 8;
export const UPGRADE_SECONDS = 5;
export const DEFAULT_TEDDY_MIN = 5;
export const DEFAULT_TEDDY_CHANCE = 0.08;

const upCache = new WeakMap<WeaponDef, WeaponDef>();
/** Upgraded numbers for a gun. Custom `upStats` win when the author set them. */
export function upgradedDef(d: WeaponDef): WeaponDef {
  if (!d) return d;
  const hit = upCache.get(d); if (hit) return hit;
  const u: WeaponDef = d.upStats
    ? { ...d, ...d.upStats, name: (d.upStats.name || d.up), up: d.up }
    : { ...d, name: d.up, dmg: Math.round(d.dmg * 2.2), mag: Math.round(d.mag * 1.5), reserve: Math.round(d.reserve * 1.6), pierce: d.pierce + 1, rate: d.rate * 1.1 };
  if (!d.upStats && d.splash) u.splash = d.splash * 1.25;
  if (!d.upStats && d.knockback) u.knockback = d.knockback * 1.25;
  upCache.set(d, u); return u;
}
export function upgradedDefOf(id: string, guns: Record<string, WeaponDef>): WeaponDef {
  const d = guns[id]; return d ? upgradedDef(d) : { name: id, up: id, dmg: 50, rate: 4, mag: 8, reserve: 80, reload: 1.5, spread: 0.04, speed: 1300, pierce: 0, snd: 'pistol' };
}


export interface PerkDef { name: string; cost: number; costSolo?: number; costCoop?: number; desc: string }
export const PERKS: Record<string, PerkDef> = {
  ironhide:   { name: PRICES.perks.ironhide.name,   cost: PRICES.perks.ironhide.cost, desc: PRICES.perks.ironhide.desc },
  quickhands: { name: PRICES.perks.quickhands.name, cost: PRICES.perks.quickhands.cost, desc: PRICES.perks.quickhands.desc },
  secondwind: { name: PRICES.perks.secondwind.name, cost: PRICES.perks.secondwind.cost, costSolo: PRICES.perks.secondwind.costSolo, costCoop: PRICES.perks.secondwind.costCoop, desc: PRICES.perks.secondwind.desc },
  rapidpulse: { name: PRICES.perks.rapidpulse.name, cost: PRICES.perks.rapidpulse.cost, desc: PRICES.perks.rapidpulse.desc }
};
export function perkCost(id: string, players = 1): number {
  const d = PERKS[id]; if (!d) return 0;
  if (id === 'secondwind') return players > 1 ? (d.costCoop ?? 1500) : (d.costSolo ?? 500);
  return d.cost;
}

export interface PowerDef { name: string; desc: string; dur?: number }
export const POWERS: Record<string, PowerDef> = {
  fullclip:   { name: 'Max Ammo',     desc: 'All ammo refilled!' },
  twicenice:  { name: 'Double Points', desc: 'Double points for 30 seconds', dur: 30 },
  bigboom:    { name: 'Nuke',         desc: 'Every zombie goes pop!' },
  onetap:     { name: 'Insta-Kill',   desc: 'One hit takes any zombie down for 30 seconds', dur: 30 },
  boardblitz: { name: 'Carpenter',    desc: 'Every window boarded up again' },
  firesale:   { name: 'Fire Sale',    desc: 'Every Mystery Box is 10 points for 30 seconds', dur: 30 }
};
export const POWER_IDS = Object.keys(POWERS);
export const BOX_NAME = 'Mystery Box';
export const PAP_NAME = 'Pack-a-Lunch';
export const BOX_COST = PRICES.box;
export const PAP_COST = PRICES.packALunch;

export { WEAPONS, WEAPON_IDS, START_WEAPON, PRESET_GUNS, mergeGuns, GUN_GROUPS, defaultBoxWeights, parseGun, blankGun, gunIdFromName } from './weapons';

/** Chance (per approach) that a zombie that just got within reach of a player swings at once, with no wind-up. Tweak here. */
export const INSTANT_ATTACK_CHANCE = 0.2;
