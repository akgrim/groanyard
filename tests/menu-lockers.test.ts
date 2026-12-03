import { describe, it, expect } from 'vitest';
import { newMenuState, menuTick, menuUsable, MENU_LOCKERS, MENU_COMPUTER, MENU_CHAIR, menuRoomMap } from '../src/sim/menuRoom';

describe('title room usables', () => {
  it('USE is only available next to the chair, the lockers or the computer, and only once free', () => {
    const s = newMenuState();
    expect(menuUsable(s, MENU_CHAIR.x, MENU_CHAIR.y)).toBe(null); // still strapped
    s.mode = 'free';
    expect(menuUsable(s, MENU_CHAIR.x, MENU_CHAIR.y)).toBe('sit');
    expect(menuUsable(s, MENU_LOCKERS.x - 40, MENU_LOCKERS.y)).toBe('lockers');
    expect(menuUsable(s, MENU_COMPUTER.x, MENU_COMPUTER.y - 36)).toBe('computer');
    expect(menuUsable(s, 4 * 40, 5 * 40)).toBe(null);
  });
  it('pressing USE at the lockers reports it', () => {
    const s = newMenuState(); s.mode = 'free';
    const r = menuTick(s, { left: 0, right: 0, mx: 0, my: 0, use: true, x: MENU_LOCKERS.x - 40, y: MENU_LOCKERS.y });
    expect(r).toBe('lockers');
  });
  it('the room has lockers and a computer, and no film reel', () => {
    const kinds = menuRoomMap().floors[0].props!.map(p => p.kind);
    expect(kinds).toContain('locker'); expect(kinds).toContain('computer'); expect(kinds).not.toContain('reel_cans');
  });
});
