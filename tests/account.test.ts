import { describe, it, expect } from 'vitest';
import { Accounts, hashPin, newSalt, pinProblem, nameKey, RemoteAccounts } from '../src/account/accounts';
import { MemKV } from '../src/account/store';
import { nameProblem, randomName, guestName, isFamilyFriendly } from '../src/account/names';
import { Leaderboard, LocalBoard, RemoteBoard, scoreProblem, ScoreEntry } from '../src/account/leaderboard';

const fast = { rounds: 1000 };
void fast;

describe('names', () => {
  it('blocks rude names, including leetspeak and spacing tricks, but not normal words', () => {
    for (const n of ['sh1t lord', 'F u c k', 'n4zi', 'Big Ass', 'h1tler99']) expect(isFamilyFriendly(n), n).toBe(false);
    for (const n of ['Dempsy', 'Cassidy', 'Hancock', 'Scrappy', 'Glass Cannon', 'Assault Kid']) expect(isFamilyFriendly(n), n).toBe(true);
  });
  it('explains bad names in plain words', () => {
    expect(nameProblem('ab')).toMatch(/3/);
    expect(nameProblem('x'.repeat(17))).toMatch(/16/);
    expect(nameProblem('<script>')).toMatch(/letters/);
    expect(nameProblem('Guest 12')).toMatch(/guest/i);
    expect(nameProblem('Mace-on Fan')).toBeNull();
  });
  it('random names are BO1 parodies that always pass the filter', () => {
    let s = 1; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 300; i++) { const n = randomName(r); expect(nameProblem(n), n).toBeNull(); }
    expect(guestName(r)).toMatch(/^Guest /);
  });
});

describe('accounts', () => {
  it('PIN rules: 4 to 6 digits', () => {
    expect(pinProblem('123')).not.toBeNull(); expect(pinProblem('1234567')).not.toBeNull(); expect(pinProblem('12a4')).not.toBeNull();
    expect(pinProblem('1234')).toBeNull(); expect(pinProblem('123456')).toBeNull();
  });
  it('hashes with a per-user salt; never stores the PIN', async () => {
    const s1 = newSalt(), s2 = newSalt();
    expect(s1).not.toBe(s2);
    const h1 = await hashPin('4321', s1, 1000), h2 = await hashPin('4321', s2, 1000);
    expect(h1).toMatch(/^[0-9a-f]{64}$/); expect(h1).not.toBe(h2);
    const kv = new MemKV(), acc = new Accounts(kv);
    const r = await acc.signIn('Mace-on Fan', '4321');
    expect(r.ok && r.created).toBe(true);
    const stored = JSON.stringify([...kv.m.get('users')!.values()]);
    expect(stored).not.toContain('4321');
    expect(stored).toContain('"salt"');
  });
  it('signs back in with the right PIN, refuses the wrong one, and names are unique ignoring case', async () => {
    const acc = new Accounts(new MemKV());
    expect((await acc.signIn('Dempsy', '1111')).ok).toBe(true);
    const again = await acc.signIn('dempsy', '1111');
    expect(again.ok && !again.created).toBe(true);
    const wrong = await acc.signIn('DEMPSY', '2222');
    expect(wrong.ok).toBe(false);
    expect(nameKey(' Dempsy  ')).toBe('dempsy');
  });
  it('slows down PIN guessing after 5 wrong tries', async () => {
    let now = 0; const acc = new Accounts(new MemKV(), null, () => now);
    await acc.signIn('Nikolai-ish', '9999');
    for (let i = 0; i < 5; i++) await acc.signIn('Nikolai-ish', '000' + i);
    const locked = await acc.signIn('Nikolai-ish', '9999');
    expect(!locked.ok && locked.why).toMatch(/Too many/);
    now += 31000;
    expect((await acc.signIn('Nikolai-ish', '9999')).ok).toBe(true);
  });
  it('a shared registry keeps names unique across devices', async () => {
    const reg = new Map<string, { salt: string; hash: string }>();
    const remote: RemoteAccounts = {
      saltFor: async k => reg.get(k)?.salt || null,
      claim: async r => { const o = reg.get(r.key); if (!o) { reg.set(r.key, { salt: r.salt, hash: r.hash }); return 'ok'; } return o.hash === r.hash ? 'ok' : 'wrong'; }
    };
    const phone = new Accounts(new MemKV(), remote), laptop = new Accounts(new MemKV(), remote);
    expect((await phone.signIn('Takeo-san', '5555')).ok).toBe(true);
    expect((await laptop.signIn('Takeo-san', '1234')).ok).toBe(false); // someone else's name
    const back = await laptop.signIn('Takeo-san', '5555');               // same person, new device
    expect(back.ok).toBe(true);
  });
});

const entry = (o: Partial<ScoreEntry> = {}): ScoreEntry => ({ name: 'Dempsy', map: 'keno', round: 8, kills: 120, points: 14000, players: 1, secs: 900, guest: false, at: 1, ...o });
describe('leaderboard', () => {
  it('anti-cheat rejects impossible scores and accepts real ones', () => {
    expect(scoreProblem(entry())).toBeNull();
    expect(scoreProblem(entry({ round: 30, kills: 1900, points: 400000, secs: 7200 }))).toBeNull();
    expect(scoreProblem(entry({ round: 50, secs: 60 }))).toBe('too fast');
    expect(scoreProblem(entry({ kills: 99999 }))).toBe('too many kills');
    expect(scoreProblem(entry({ points: 10_000_000 }))).toBe('too many points');
    expect(scoreProblem(entry({ round: 2.5 }))).toBe('bad numbers');
    expect(scoreProblem(entry({ players: 7 }))).toBe('bad player count');
    expect(scoreProblem(entry({ map: '../x' }))).toBe('bad map');
  });
  it('local board sorts by round, points or kills, per map, best line per player', async () => {
    const lb = new Leaderboard(new LocalBoard(new MemKV()));
    await lb.submit(entry({ name: 'A', round: 5, kills: 60, points: 9000, secs: 600, at: 1 }));
    await lb.submit(entry({ name: 'B', round: 9, kills: 50, points: 8000, secs: 1200, at: 2 }));
    await lb.submit(entry({ name: 'A', round: 7, kills: 90, points: 12000, secs: 900, at: 3 }));
    await lb.submit(entry({ name: 'C', map: 'house', round: 20, kills: 700, points: 90000, secs: 5000, at: 4 }));
    const r = await lb.submit(entry({ name: 'Cheat', round: 90, secs: 10, at: 5 }));
    expect(r.saved).toBe(false);
    expect((await lb.top('keno', 'round')).map(e => e.name + e.round)).toEqual(['B9', 'A7']);
    expect((await lb.top('keno', 'kills')).map(e => e.name)).toEqual(['A', 'B']);
    expect((await lb.top('house', 'points')).map(e => e.name)).toEqual(['C']);
    expect(lb.lastSource).toBe('device');
  });
  it('remote board is used when configured; guests stay local; falls back when offline', async () => {
    const posted: any[] = []; let up = true;
    const fake = (async (url: string, init?: any) => {
      if (!up) throw new Error('offline');
      if (init?.method === 'POST') { posted.push(JSON.parse(init.body)); return new Response('{}'); }
      return new Response(JSON.stringify(posted.filter(p => url.includes('map=' + p.map))));
    }) as unknown as typeof fetch;
    const lb = new Leaderboard(new LocalBoard(new MemKV()), new RemoteBoard('https://example.test', fake));
    expect((await lb.submit(entry({ name: 'Rich', at: 9 }))).shared).toBe(true);
    expect((await lb.submit(entry({ name: 'Guest Box12', guest: true, at: 10 }))).shared).toBe(false);
    expect(posted.map(p => p.name)).toEqual(['Rich']);
    expect((await lb.top('keno', 'round')).length).toBe(1); expect(lb.lastSource).toBe('online');
    up = false;
    expect((await lb.top('keno', 'round')).length).toBe(2); expect(lb.lastSource).toBe('device');
  });
});
