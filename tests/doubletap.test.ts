import { describe, it, expect } from 'vitest';
import { DoubleTap, DOUBLE_TAP_MS } from '../src/game/doubleTap';
import { TouchSticks } from '../src/game/touch';

describe('I: double-tap toggles AUTO', () => {
  it('second press inside the window fires once, then re-arms', () => {
    const d = new DoubleTap();
    expect(d.tap(1000)).toBe(false);
    expect(d.tap(1000 + DOUBLE_TAP_MS - 10)).toBe(true);
    expect(d.tap(1000 + DOUBLE_TAP_MS + 20)).toBe(false); // a third quick press starts a new pair
    expect(d.tap(1000 + DOUBLE_TAP_MS + 100)).toBe(true);
  });
  it('slow presses never toggle', () => {
    const d = new DoubleTap();
    for (let i = 0; i < 5; i++) expect(d.tap(i * 600)).toBe(false);
  });
  it('quick taps on the aim side are reported (two of them = double-tap the right stick)', () => {
    const t = new TouchSticks(); t.width = 800; t.height = 400;
    const seen: number[] = []; t.onQuickTap = ms => seen.push(ms);
    t.down(1, 600, 200, 0); t.up(1, 601, 200, 60);
    t.down(2, 600, 200, 150); t.up(2, 600, 201, 210);
    expect(seen.length).toBe(2);
    const d = new DoubleTap(); expect(d.tap(seen[0])).toBe(false); expect(d.tap(seen[1])).toBe(true);
  });
});
