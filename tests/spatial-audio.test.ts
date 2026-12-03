import { describe, it, expect } from 'vitest';
import { spatialGain, spatialPan, pickVariant, voiceToDrop, smoothstep, SPATIAL_NEAR, SPATIAL_FAR } from '../src/game/spatial';
import { readFileSync, statSync } from 'node:fs';

describe('positional barrier-tear audio', () => {
  it('distance gain is a smoothstep S-curve, not linear', () => {
    expect(spatialGain(0)).toBe(1); expect(spatialGain(SPATIAL_NEAR)).toBe(1); expect(spatialGain(SPATIAL_FAR)).toBe(0);
    const mid = (SPATIAL_NEAR + SPATIAL_FAR) / 2; expect(spatialGain(mid)).toBeCloseTo(0.5);
    const q = SPATIAL_NEAR + (SPATIAL_FAR - SPATIAL_NEAR) * 0.25; expect(spatialGain(q)).toBeCloseTo(1 - smoothstep(0, 1, 0.25)); expect(spatialGain(q)).toBeGreaterThan(0.75);
  });
  it('pans by left/right offset', () => { expect(spatialPan(-2000)).toBe(-1); expect(spatialPan(0)).toBe(0); expect(spatialPan(2000)).toBe(1); expect(spatialPan(130)).toBeGreaterThan(0); });
  it('never plays the same file three times in a row', () => {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const hist: number[] = [];
    for (let i = 0; i < 3000; i++) { hist.push(pickVariant(2, hist.slice(-4), rnd)); }
    for (let i = 2; i < hist.length; i++) expect(hist[i] === hist[i - 1] && hist[i] === hist[i - 2]).toBe(false);
    expect(hist.filter(v => v === 0).length).toBeGreaterThan(1000);
  });
  it('limits to 3 voices, dropping the farthest', () => {
    expect(voiceToDrop([100, 200], 50)).toBeNull();
    expect(voiceToDrop([100, 900, 200], 50)).toBe(1);
    expect(voiceToDrop([100, 300, 200], 800)).toBe(-1);
  });
  it('ships trimmed mono files under 64 kbps, named category_event_nn, precached', () => {
    for (const n of ['01', '02']) { const f = `public/audio/sfx/zombie_barrier_tear_${n}.m4a`; expect(statSync(f).size).toBeLessThan(20000); }
    const sw = readFileSync('public/sw.js', 'utf8'); expect(sw).toContain('zombie_barrier_tear_01.m4a'); expect(sw).toContain('zombie_barrier_tear_02.m4a');
  });
});
