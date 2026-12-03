/* Map-level power tradeoff. Turning the power on can open power-gated doors and, on
   Kino-style maps, start a new zombie type. Names are original spoofs. */

export type PowerConsequence = 'none' | 'gremlin' | 'brute';

export const CONSEQUENCE_LABEL: Record<PowerConsequence, string> = {
  none: 'None — dog rounds only (no extra type)',
  gremlin: 'Gas Gremlins — crawling gas zombies after power (Keno / Kino flow)',
  brute: 'Extra brutes start showing up after power'
};

export interface PowerSettings { consequence: PowerConsequence }

export function defaultPower(): PowerSettings { return { consequence: 'none' }; }

export function parsePower(raw: any): PowerSettings {
  const c = raw && String(raw.consequence || raw.type || '');
  if (c === 'gremlin' || c === 'brute' || c === 'none') return { consequence: c };
  return defaultPower();
}

export const GREMLIN_NAME = 'Gas Gremlin';
export const GREMLIN_CHANCE = 0.18;
export const GAS_SECONDS = 5.5;
export const GAS_RADIUS = 52;
export const GAS_DPS = 22;
