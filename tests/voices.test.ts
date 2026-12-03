import { describe, it, expect } from 'vitest';
import { stealPlan, fadeGain, shotVariation, STEAL_FADE_MS, MAX_PER_GUN, MAX_GLOBAL, PITCH_VAR, GAIN_VAR_DB } from '../src/game/voices';

describe('gunshot voice stealing', () => {
  it('the previous shot of the same gun is faded, never left to overlap in full', () => {
    const p = stealPlan([{ gun: 'm14', start: 0 }], 'm14');
    expect(p.fade.length).toBe(1); expect(p.drop.length).toBe(0);
  });
  it('another gun is left alone', () => {
    const p = stealPlan([{ gun: 'ak74u', start: 0 }], 'm14'); expect(p.fade).toEqual([]); expect(p.drop).toEqual([]);
  });
  it('the fade is short: 40-80 ms, linear to silence', () => {
    expect(STEAL_FADE_MS).toBeGreaterThanOrEqual(40); expect(STEAL_FADE_MS).toBeLessThanOrEqual(80);
    expect(fadeGain(0)).toBe(1); expect(fadeGain(STEAL_FADE_MS / 2)).toBeCloseTo(0.5, 5); expect(fadeGain(STEAL_FADE_MS)).toBe(0); expect(fadeGain(999)).toBe(0);
  });
  it('caps: at most MAX_PER_GUN per gun and MAX_GLOBAL overall (oldest dropped)', () => {
    const v = Array.from({ length: 5 }, (_, i) => ({ gun: 'm14', start: i, fading: true }));
    const p = stealPlan(v, 'm14'); expect(v.length - p.drop.length).toBeLessThanOrEqual(MAX_PER_GUN - 1); expect(p.drop[0].start).toBe(0);
    const g = Array.from({ length: 9 }, (_, i) => ({ gun: 'g' + i, start: i }));
    const q = stealPlan(g, 'new'); expect(g.length - q.drop.length).toBeLessThanOrEqual(MAX_GLOBAL - 1);
  });
  it('variation stays inside +-4 % pitch and +-1.5 dB', () => {
    let lo = 9, hi = 0, glo = 9, ghi = 0; for (let i = 0; i <= 100; i++) { const r = shotVariation(() => i / 100 - 1e-9); lo = Math.min(lo, r.rate); hi = Math.max(hi, r.rate); glo = Math.min(glo, r.gain); ghi = Math.max(ghi, r.gain); }
    expect(lo).toBeGreaterThanOrEqual(1 - PITCH_VAR - 1e-6); expect(hi).toBeLessThanOrEqual(1 + PITCH_VAR + 1e-6);
    expect(glo).toBeGreaterThanOrEqual(Math.pow(10, -GAIN_VAR_DB / 20) - 1e-6); expect(ghi).toBeLessThanOrEqual(Math.pow(10, GAIN_VAR_DB / 20) + 1e-6);
  });
});
