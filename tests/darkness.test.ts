import { describe, it, expect } from 'vitest';
import { lightAt, silhouetteTint } from '../src/game/lighting';

const open = () => false;
describe('G: darkness and zombie silhouettes', () => {
  const glow = { x: 0, y: 0, r: 200, power: 0.9 };
  it('lit near a light, dark beyond its reach', () => {
    expect(lightAt(10, 0, [glow], open, 40)).toBeGreaterThan(0.8);
    expect(lightAt(400, 0, [glow], open, 40)).toBe(0);
  });
  it('a wall between light and zombie keeps it dark', () => {
    const wallAt3 = (cx: number) => cx === 2;
    expect(lightAt(140, 10, [glow], wallAt3, 40)).toBe(0);
  });
  it('flashlight cone only lights what is in front', () => {
    const cone = { x: 0, y: 0, r: 500, a0: -0.4, a1: 0.4, power: 1 };
    expect(lightAt(200, 0, [cone], open, 40)).toBeGreaterThan(0.5);
    expect(lightAt(-200, 0, [cone], open, 40)).toBe(0);
  });
  it('dark = pure black silhouette, half-lit = dimmed, lit = normal', () => {
    expect(silhouetteTint(0)).toBe(0x000000);
    const mid = silhouetteTint(0.3)!; expect(mid).toBeGreaterThan(0); expect(mid).toBeLessThan(0xffffff);
    expect(silhouetteTint(0.9)).toBeNull();
  });
});
