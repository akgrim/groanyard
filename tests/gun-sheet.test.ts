import { describe, it, expect } from 'vitest';
import { GUN_SPECS, gunGeom, specFor, SHEET_W, SHEET_H, heldLength } from '../src/game/gunSheet';
import { heldPlace } from '../src/game/gunArt';
import { gunClass } from '../src/game/gunClass';
import { WEAPONS, GUN_GROUPS } from '../src/sim/weapons';

describe('gun sprite sheet', () => {
  const ids = GUN_GROUPS.flatMap(g => g.ids);
  it('has its own drawing for every gun in the game, including the Waffe', () => {
    for (const id of ids) expect(GUN_SPECS[id], id).toBeTruthy();
    expect(GUN_SPECS.wunderwaffle).toBeTruthy();
    for (const id of Object.keys(GUN_SPECS)) expect(WEAPONS[id], 'unknown gun ' + id).toBeTruthy();
  });
  it('grip, fore-hand and muzzle points lie inside the sprite, muzzle ahead of the grip', () => {
    for (const [id, spec] of Object.entries(GUN_SPECS)) {
      const g = gunGeom(spec);
      for (const [n, v, max] of [['gx', g.gx, SHEET_W], ['mx', g.mx, SHEET_W], ['fx', g.fx, SHEET_W], ['gy', g.gy, SHEET_H], ['my', g.my, SHEET_H], ['fy', g.fy, SHEET_H]] as const) expect(v, id + ' ' + n).toBeGreaterThan(0), expect(v, id + ' ' + n).toBeLessThan(max);
      expect(g.mx, id).toBeGreaterThan(g.gx + 8);
      expect(spec.len + 4, id).toBeLessThanOrEqual(SHEET_W);
    }
  });
  it('each gun has its own muzzle offset (they differ by gun)', () => {
    const offs = new Set(Object.values(GUN_SPECS).map(s => { const g = gunGeom(s); return Math.round((g.mx - g.gx) * 10) + ':' + Math.round(g.my - g.gy); }));
    expect(offs.size).toBeGreaterThan(20);
  });
  it('the muzzle follows the aim at every angle and sits ahead of the player (also for remote players: same pure function)', () => {
    for (const id of Object.keys(GUN_SPECS)) for (let a = 0; a < 72; a++) {
      const ang = (a / 72) * Math.PI * 2 - Math.PI, cls = gunClass(id, WEAPONS[id]), h = heldPlace(id, cls, ang, 0, 0);
      const ahead = (h.bx - h.hx) * Math.cos(ang) + (h.by - h.hy) * Math.sin(ang);
      expect(ahead, `${id} @${ang.toFixed(2)}`).toBeGreaterThan(heldLength(specFor(id, cls)) * 0.4);
      const r = Math.hypot(h.bx, h.by); expect(r).toBeGreaterThan(14); expect(r).toBeLessThan(48);
      expect(h.flipY).toBe(Math.cos(ang) < 0);
    }
  });
  it('aiming left mirrors the gun so it is never upside down, and the muzzle stays on the aim line', () => {
    const east = heldPlace('m16', 'rifle', 0, 0, 0), west = heldPlace('m16', 'rifle', Math.PI, 0, 0);
    expect(east.flipY).toBe(false); expect(west.flipY).toBe(true);
    expect(Math.abs(east.bx + west.bx)).toBeLessThan(0.01); // mirror images
    expect(Math.abs(east.by + west.by)).toBeLessThan(0.01 + 11);
  });
  it('recoil pulls the gun back and a reload tilts it', () => {
    const rest = heldPlace('m14', 'rifle', 0, 0, 0), fired = heldPlace('m14', 'rifle', 0, 0.1, 0), rl = heldPlace('m14', 'rifle', 0, 0, 0.4);
    expect(fired.bx).toBeLessThan(rest.bx); expect(rl.rot).not.toBe(rest.rot);
  });
});
