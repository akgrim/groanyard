import { describe, it, expect } from 'vitest';
import { newEgg, eggWiggle, eggWalk, ARM_NEED } from '../src/game/menu';

describe('interrogation chair egg', () => {
  it('wiggling only one control frees only that arm', () => {
    const s = newEgg();
    for (let i = 0; i < ARM_NEED * 2; i++) eggWiggle(s, 0, i % 2 ? 1 : -1);
    expect(s.free).toEqual([true, false]);
    expect(s.standing).toBe(false);
  });
  it('holding one direction does not count; both arms free makes him stand', () => {
    const s = newEgg();
    for (let i = 0; i < 50; i++) eggWiggle(s, 0, 1);
    expect(s.arms[0]).toBe(1);
    let last: string | null = null;
    for (let i = 0; i < ARM_NEED * 2 && !s.standing; i++) { eggWiggle(s, 0, i % 2 ? 1 : -1); last = eggWiggle(s, 1, i % 2 ? 1 : -1); }
    expect(s.standing).toBe(true);
    expect(last).toBe('stand');
  });
  it('walks away and sits again when he returns to the chair', () => {
    const s = newEgg(); s.standing = true;
    expect(eggWalk(s, 10, 300)).toBe(null);
    for (let i = 0; i < 10; i++) eggWalk(s, 15, 300);
    expect(s.away).toBe(true);
    let r = null; for (let i = 0; i < 30 && !r; i++) r = eggWalk(s, -10, 300);
    expect(r).toBe('sit');
    expect(s.standing).toBe(false);
    expect(s.free).toEqual([false, false]);
  });
});
