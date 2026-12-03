/* Groanyard world data: weapons, tonics (perks), power-up drops. All names are original.
   Change prices and numbers here. Round and horde balance lives in src/data/difficulty.json. */
import DIFF from '../data/difficulty.json';

export const D = DIFF;
export const CELL = 40;          // world units per map cell (same as the PocketOS version)
export const TICK_HZ = 30;       // simulation steps per second (fixed, for replays and future online play)
export const DT = 1 / TICK_HZ;

export interface WeaponDef {
  name: string; up: string; dmg: number; rate: number; mag: number; reserve: number; reload: number;
  spread: number; speed: number; pierce: number; pellets?: number; life?: number; splash?: number;
  cost?: number; crate?: boolean; snd: string;
}
export const WEAPONS: Record<string, WeaponDef> = {
  popper:     { name: 'Tin Popper',  up: 'Brass Popper',  dmg: 50,  rate: 4.5, mag: 8,   reserve: 80,  reload: 1.3, spread: 0.03, speed: 1300, pierce: 0, snd: 'pistol' },
  longtom:    { name: 'Long Tom',    up: 'Longer Tom',    dmg: 150, rate: 2.2, mag: 10,  reserve: 60,  reload: 2.0, spread: 0.01, speed: 1700, pierce: 3, snd: 'rifle', cost: 500 },
  buzzline:   { name: 'Buzzline',    up: 'Hornet Nest',   dmg: 40,  rate: 11,  mag: 32,  reserve: 192, reload: 2.0, spread: 0.09, speed: 1300, pierce: 0, snd: 'smg', cost: 1000 },
  barndoor:   { name: 'Barn Door',   up: 'Castle Gate',   dmg: 48,  rate: 1.4, mag: 6,   reserve: 48,  reload: 2.6, spread: 0.30, speed: 1150, pierce: 0, pellets: 7, life: 0.3, snd: 'shotgun', cost: 1200 },
  rivet:      { name: 'Rivet Rifle', up: 'Bolt Thrower',  dmg: 75,  rate: 8,   mag: 30,  reserve: 210, reload: 2.2, spread: 0.05, speed: 1500, pierce: 1, snd: 'rifle', cost: 1400 },
  hailstorm:  { name: 'Hailstorm',   up: 'Thunderhead',   dmg: 90,  rate: 10,  mag: 100, reserve: 400, reload: 4.0, spread: 0.08, speed: 1500, pierce: 1, snd: 'lmg', crate: true },
  sizzler:    { name: 'Sizzler',     up: 'Scorcher',      dmg: 420, rate: 3,   mag: 20,  reserve: 160, reload: 2.5, spread: 0.02, speed: 900,  pierce: 0, splash: 55, snd: 'zap', crate: true },
  thumper:    { name: 'Thumper',     up: 'Earthshaker',   dmg: 700, rate: 1.3, mag: 6,   reserve: 36,  reload: 2.8, spread: 0.0,  speed: 700,  pierce: 0, splash: 95, snd: 'boom', crate: true },
  handcannon: { name: 'Hand Cannon', up: 'Hand Howitzer', dmg: 300, rate: 3,   mag: 6,   reserve: 60,  reload: 1.8, spread: 0.02, speed: 1600, pierce: 2, snd: 'rifle', crate: true }
};
export const WEAPON_IDS = Object.keys(WEAPONS);
export const START_WEAPON = 'popper';
export const UPGRADE_COST = 5000;
export const UPGRADED_AMMO_COST = 2500;
export const CRATE_COST = 950;
export const CRATE_SPIN = 2.4;
export const CRATE_WAIT = 8;
export const UPGRADE_SECONDS = 2.5;

const upCache: Record<string, WeaponDef> = {};
export function upgradedDef(id: string): WeaponDef {
  if (upCache[id]) return upCache[id];
  const d = WEAPONS[id];
  const u: WeaponDef = { ...d, name: d.up, dmg: d.dmg * 2.2, mag: Math.round(d.mag * 1.5), reserve: Math.round(d.reserve * 1.6), pierce: d.pierce + 1, rate: d.rate * 1.1 };
  if (d.splash) u.splash = d.splash * 1.25;
  return (upCache[id] = u);
}

export interface PerkDef { name: string; cost: number; desc: string }
export const PERKS: Record<string, PerkDef> = {
  ironhide:   { name: 'Iron Hide',   cost: 2500, desc: 'more health' },
  quickhands: { name: 'Quickhands',  cost: 2000, desc: 'reload twice as fast' },
  secondwind: { name: 'Second Wind', cost: 1500, desc: 'get back up once when you go down' },
  rapidpulse: { name: 'Rapid Pulse', cost: 2000, desc: 'shoot 30% faster' }
};

export interface PowerDef { name: string; desc: string; dur?: number }
export const POWERS: Record<string, PowerDef> = {
  fullclip:   { name: 'Full Clip',   desc: 'All ammo refilled!' },
  twicenice:  { name: 'Twice Nice',  desc: 'Double points for 30 seconds', dur: 30 },
  bigboom:    { name: 'Big Boom',    desc: 'Every zombie goes pop!' },
  onetap:     { name: 'One Tap',     desc: 'One hit takes any zombie down for 30 seconds', dur: 30 },
  boardblitz: { name: 'Board Blitz', desc: 'Every window boarded up again' }
};
export const POWER_IDS = Object.keys(POWERS);
