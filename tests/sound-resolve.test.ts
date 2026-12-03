import { describe, it, expect } from 'vitest';
import { resolveSound, SLOT_BY_ID, gunClassOf, roomSlotId } from '../src/game/soundSlots';

const none = () => false;
describe('sound resolution order: upload > built-in > class/group default > procedural', () => {
  it('guns', () => {
    const cls = gunClassOf('m14'), fb = `gunclass_${cls}_fire`;
    expect(SLOT_BY_ID.get('gun_m14_fire')!.fallback).toBe(fb);
    const builtin = (id: string) => id === 'sfx_gun_m14_fire';
    // upload on the gun wins over everything
    expect(resolveSound('gun_m14_fire', s => s === 'gun_m14_fire' || s === fb, builtin)).toEqual({ from: 'upload', slot: 'gun_m14_fire' });
    // a class default upload never overrides the built-in per-gun sound
    expect(resolveSound('gun_m14_fire', s => s === fb, builtin)).toEqual({ from: 'builtin', ids: ['sfx_gun_m14_fire'] });
    // no built-in: the class default upload
    expect(resolveSound('gun_m14_fire', s => s === fb, none)).toEqual({ from: 'class', slot: fb });
    // nothing at all: the procedural class sound
    expect(resolveSound('gun_m14_fire', none, none)).toEqual({ from: 'procedural', proc: `gun:${cls}:fire` });
    // hammer click has no built-in: class upload, else procedural click
    expect(resolveSound('gun_m14_empty', s => s === `gunclass_${cls}_empty`, () => true)).toEqual({ from: 'class', slot: `gunclass_${cls}_empty` });
    expect(resolveSound('gun_m14_empty', none, none)).toEqual({ from: 'procedural', proc: `gun:${cls}:empty` });
    expect(SLOT_BY_ID.get(fb)!.covers).toContain('gun_m14_fire');
  });
  it('zombie groans by type', () => {
    const b = (id: string) => id.startsWith('sfx_zombie_groan_');
    expect(resolveSound('zombie_groan_brute', s => s === 'zombie_groan_default', b).from).toBe('builtin');
    expect(resolveSound('zombie_groan_brute', s => s === 'zombie_groan_brute' || s === 'zombie_groan_default', b)).toEqual({ from: 'upload', slot: 'zombie_groan_brute' });
    expect(resolveSound('zombie_groan_brute', s => s === 'zombie_groan_default', none)).toEqual({ from: 'class', slot: 'zombie_groan_default' });
    expect(resolveSound('zombie_groan_brute', none, none)).toEqual({ from: 'procedural', proc: 'groan:brute' });
  });
  it('room ambience', () => {
    const lobby = roomSlotId(0, 'Lobby');
    expect(resolveSound(lobby, s => s === lobby || s === 'ambience_default', none)).toEqual({ from: 'upload', slot: lobby });
    expect(resolveSound(lobby, s => s === 'ambience_default', none)).toEqual({ from: 'class', slot: 'ambience_default' });
    expect(resolveSound(lobby, none, none)).toEqual({ from: 'procedural', proc: 'ambience' });
    expect(SLOT_BY_ID.get('ambience_default')!.covers).toContain(lobby);
  });
  it('plain SFX keep their built-in and have no class fallback', () => {
    expect(resolveSound('box_open', none, id => id === 'sfx_box_open')).toEqual({ from: 'builtin', ids: ['sfx_box_open'] });
    expect(resolveSound('box_open', none, none)).toEqual({ from: 'none' });
  });
});

describe('shipped defaults', () => {
  it('shipped gun sounds beat the older built-ins but lose to any upload', () => {
    const has = (id: string) => id === 'gun_fire_default_01' || id === 'sfx_gun_m14_fire';
    expect(resolveSound('gun_m14_fire', none, has)).toEqual({ from: 'builtin', ids: ['gun_fire_default_01'] });
    expect(resolveSound('gun_m14_fire', s => s === 'gun_m14_fire', has)).toEqual({ from: 'upload', slot: 'gun_m14_fire' });
    expect(resolveSound('gun_m14_fire', none, id => id === 'sfx_gun_m14_fire')).toEqual({ from: 'builtin', ids: ['sfx_gun_m14_fire'] });
    expect(resolveSound('gun_m14_reload', none, id => id === 'gun_reload_default_01')).toEqual({ from: 'builtin', ids: ['gun_reload_default_01'] });
    expect(resolveSound('music_round_start', none, id => id === 'music_round_start_01')).toEqual({ from: 'builtin', ids: ['music_round_start_01'] });
  });
});
