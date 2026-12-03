import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Accounts, ADMIN_REC, isAdminUser, hashPin } from '../src/account/accounts';
import { MemKV } from '../src/account/store';
import { SOUND_SLOTS, SLOT_BY_ID, GROAN_SLOTS, MUSIC_SLOTS, uploadProblem, uploadName, clampFreq, roomSlotId } from '../src/game/soundSlots';
import { WEAPONS, KENO_ROOMS } from '../src/sim';

describe('Admin profile', () => {
  it('ships only a salted hash that matches PIN 7315, and the PIN is nowhere in the code', async () => {
    expect(await hashPin('7315', ADMIN_REC.salt)).toBe(ADMIN_REC.hash);
    const src = readFileSync('src/account/accounts.ts', 'utf8'); expect(src).not.toContain('7315');
  });
  it('signs in with the right PIN, refuses others, and cannot be created or overwritten', async () => {
    const a = new Accounts(new MemKV());
    const bad = await a.signIn('Admin', '1234'); expect(bad.ok).toBe(false);
    const ok = await a.signIn('admin', '7315'); expect(ok.ok).toBe(true); if (ok.ok) { expect(ok.created).toBe(false); expect(isAdminUser(ok.user)).toBe(true); }
    expect(isAdminUser({ key: 'artur', name: 'Artur' })).toBe(false);
  });
});
describe('Sound slots', () => {
  it('names are snake_case category_event and unique', () => {
    const ids = SOUND_SLOTS.map(s => s.id); expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(_[a-z0-9]+)+$/);
    expect(uploadName('zombie_barrier_tear', 3, 'M4A')).toBe('zombie_barrier_tear_03.m4a');
  });
  it('every gun has fire, reload and hammer-click slots; every zombie type a groan with a frequency; every Keno room an ambience slot', () => {
    for (const id of Object.keys(WEAPONS)) for (const ev of ['fire', 'reload', 'empty']) expect(SLOT_BY_ID.has(`gun_${id}_${ev}`), id + ev).toBe(true);
    for (const t of ['walker', 'brute', 'skitter', 'gremlin']) { const s = GROAN_SLOTS.find(g => g.id === 'zombie_groan_' + t); expect(s?.freq).toBeTruthy(); }
    KENO_ROOMS.forEach((rooms, f) => rooms.forEach(r => expect(SLOT_BY_ID.has(roomSlotId(f, r.name)), r.name).toBe(true)));
    for (const id of ['music_round_start', 'music_round_end', 'music_game_over', 'music_egg_song', 'ambience_title_room']) expect(MUSIC_SLOTS.some(m => m.id === id)).toBe(true);
    for (const id of ['zombie_barrier_tear', 'box_open', 'door_open', 'powerup_max_ammo', 'perk_ironhide', 'pap_start']) expect(SLOT_BY_ID.get(id)?.section).toBe('sfx');
  });
  it('uploads: m4a/mp3/ogg/wav only, size-capped', () => {
    const s = SLOT_BY_ID.get('box_open')!, m = SLOT_BY_ID.get('music_round_start')!;
    expect(uploadProblem(s, 'a.m4a', 'audio/mp4', 1000)).toBeNull();
    expect(uploadProblem(s, 'a.wav', 'audio/wav', 1000)).toBeNull();
    expect(uploadProblem(s, 'a.flac', 'audio/flac', 1000)).toMatch(/m4a/);
    expect(uploadProblem(s, 'a.mp3', 'image/png', 1000)).toMatch(/not audio/);
    expect(uploadProblem(s, 'a.mp3', 'audio/mpeg', 3 * 1048576)).toMatch(/Too big/);
    expect(uploadProblem(m, 'a.mp3', 'audio/mpeg', 3 * 1048576)).toBeNull();
  });
  it('frequency settings are clamped and min <= max', () => {
    expect(clampFreq({ min: 9, max: 2 }, { min: 3, max: 7 })).toEqual({ min: 9, max: 9 });
    expect(clampFreq({ min: -5, max: 9999 }, { min: 3, max: 7 })).toEqual({ min: 0, max: 600 });
    expect(clampFreq(undefined, { min: 3, max: 7 })).toEqual({ min: 3, max: 7 });
  });
});
