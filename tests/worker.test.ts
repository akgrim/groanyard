import { describe, it, expect } from 'vitest';
// @ts-expect-error plain JS worker
import worker from '../leaderboard/worker.js';
import { hashPin, newSalt } from '../src/account/accounts';

class FakeKV { m = new Map<string, string>(); async get(k: string, t?: string) { const v = this.m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; } async put(k: string, v: string) { this.m.set(k, v); } }
const env = { GROANYARD: new FakeKV() };
const call = (method: string, path: string, body?: unknown) => worker.fetch(new Request('https://lb.test' + path, { method, body: body ? JSON.stringify(body) : undefined, headers: { 'content-type': 'application/json' } }), env);

describe('optional leaderboard worker (runs on Cloudflare free tier)', () => {
  it('claims names, rejects wrong PINs, keeps scores sorted, refuses fakes', async () => {
    const salt = newSalt(), hash = await hashPin('1234', salt, 1000);
    expect((await call('GET', '/accounts/dempsy')).status).toBe(404);
    expect((await call('POST', '/accounts', { name: 'Dempsy', key: 'dempsy', salt, hash })).status).toBe(200);
    expect(((await (await call('GET', '/accounts/dempsy')).json()) as any).salt).toBe(salt);
    expect((await call('POST', '/accounts', { name: 'Dempsy', key: 'dempsy', salt, hash: 'f'.repeat(64) })).status).toBe(403);
    expect((await call('POST', '/accounts', { name: 'Dempsy', key: 'dempsy', salt: newSalt(), hash })).status).toBe(409);
    const s = { name: 'Dempsy', map: 'keno', round: 8, kills: 120, points: 14000, players: 1, secs: 900, guest: false, at: 1, proof: hash };
    expect((await call('POST', '/scores', s)).status).toBe(200);
    expect((await call('POST', '/scores', { ...s, proof: 'nope' })).status).toBe(403);
    expect((await call('POST', '/scores', { ...s, round: 80, secs: 30 })).status).toBe(400);
    const top = (await (await call('GET', '/scores?map=keno&sort=round&n=5')).json()) as any[];
    expect(top.map(e => e.name + e.round)).toEqual(['Dempsy8']);
  });
});
