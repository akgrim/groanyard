import { describe, it, expect } from 'vitest';
import { planSync, cleanBase } from '../src/game/sharedSounds';

const e = (slot: string, name: string, id: string) => ({ slot, name, id, size: 10, type: 'audio/mp4' });
describe('shared sounds client', () => {
  it('downloads only what changed, keeps what matches, forgets what the admin removed', () => {
    const remote = [e('a', 'a_01.m4a', '1'), e('a', 'a_02.m4a', '2'), e('b', 'b_01.m4a', '9')];
    const have = [{ slot: 'a', name: 'a_01.m4a', id: '1' }, { slot: 'b', name: 'b_01.m4a', id: '8' }, { slot: 'c', name: 'c_01.m4a', id: '5' }];
    const p = planSync(remote, have);
    expect(p.fetch.map(f => f.name)).toEqual(['a_02.m4a', 'b_01.m4a']); // new + changed hash
    expect(p.keep.map(f => f.name)).toEqual(['a_01.m4a']);
    expect(p.drop.map(f => f.slot)).toEqual(['c']);
    expect(planSync(remote, remote).fetch).toHaveLength(0); // second visit downloads nothing
  });
  it('only accepts an https worker address (or localhost for tests); blank means off', () => {
    expect(cleanBase('')).toBe(''); expect(cleanBase(undefined)).toBe('');
    expect(cleanBase('https://groanyard-sounds.me.workers.dev/')).toBe('https://groanyard-sounds.me.workers.dev');
    expect(cleanBase('http://evil.example')).toBe(''); expect(cleanBase('javascript:alert(1)')).toBe('');
    expect(cleanBase('http://127.0.0.1:4198')).toBe('http://127.0.0.1:4198');
  });
});
