import { describe, it, expect } from 'vitest';
import { TouchSticks, STICK_R } from '../src/game/touch';

const W = 400;
function mk() { const t = new TouchSticks(); t.width = W; return t; }

describe('floating twin sticks', () => {
  it('left half moves, right half aims, centred where the finger lands', () => {
    const t = mk();
    t.down(1, 50, 600, 0); t.down(2, 300, 600, 0);
    t.moveTo(1, 50 + STICK_R, 600, 10); t.moveTo(2, 300, 600 - 30, 10);
    expect(t.vec('move')).toMatchObject({ x: 1, y: 0 });
    const a = t.vec('aim'); expect(a.x).toBeCloseTo(0); expect(a.y).toBeLessThan(0);
  });
  it('a stuck stick is taken over by the next finger on that side', () => {
    const t = mk();
    t.down(1, 50, 600, 0); // its up is never delivered
    t.down(7, 120, 500, 100); t.moveTo(7, 120, 500 + STICK_R, 110);
    expect(t.move!.id).toBe(7); expect(t.vec('move').y).toBeCloseTo(1);
    t.moveTo(1, 0, 0, 120); // late events from the lost finger are ignored
    expect(t.vec('move').y).toBeCloseTo(1);
  });
  it('cancel drops the stick with no tap or knife', () => {
    const t = mk();
    t.down(3, 300, 300, 0); t.cancel(3);
    expect(t.aim).toBeNull(); expect(t.taps).toBe(0);
  });
  it('tap then fast swipe knifes in the swipe direction; tap then hold still aims', () => {
    const t = mk();
    t.down(1, 300, 300, 0); t.up(1, 302, 301, 80);
    t.down(2, 300, 300, 150); t.moveTo(2, 300, 340, 220);
    expect(t.takeKnife()).toBeCloseTo(Math.PI / 2);
    const u = mk();
    u.down(1, 300, 300, 0); u.up(1, 300, 300, 50);
    u.down(2, 300, 300, 100); u.moveTo(2, 320, 300, 400); // slow
    expect(u.takeKnife()).toBeNull(); expect(u.vec('aim').x).toBeGreaterThan(0);
  });
  it('no knife while a grenade is armed', () => {
    const t = mk(); t.canKnife = () => false;
    t.down(1, 300, 300, 0); t.up(1, 300, 300, 50);
    t.down(2, 300, 300, 100); t.moveTo(2, 360, 300, 150);
    expect(t.takeKnife()).toBeNull();
  });
  it('500 random multi-finger cycles never leave a stick behind', () => {
    const t = mk(); let seed = 3; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 500; i++) {
      const ids = [i * 3 + 1, i * 3 + 2];
      t.down(ids[0], r() * 190, 500, i * 1000); t.down(ids[1], 210 + r() * 190, 500, i * 1000);
      const ang = r() * Math.PI * 2;
      t.moveTo(ids[0], t.move!.ox + Math.cos(ang) * 80, t.move!.oy + Math.sin(ang) * 80, i * 1000 + 200);
      const v = t.vec('move'); expect(Math.atan2(v.y, v.x)).toBeCloseTo(Math.atan2(Math.sin(ang), Math.cos(ang)), 5);
      if (r() < 0.3) t.cancel(ids[0]); else t.up(ids[0], 0, 0, i * 1000 + 300);
      if (r() < 0.3) t.cancel(ids[1]); else t.up(ids[1], 300, 500, i * 1000 + 300);
      expect(t.active()).toBe(0);
    }
  });
});
