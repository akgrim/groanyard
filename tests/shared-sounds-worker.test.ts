import { describe, it, expect } from 'vitest';
// @ts-expect-error plain JS worker
import worker, { sniff, LIMITS } from '../shared-sounds/worker.js';

class FakeKV {
  m = new Map<string, { v: any; meta?: any }>(); writes = 0;
  async get(k: string, t?: string) { const e = this.m.get(k); if (!e) return null; return t === 'json' ? JSON.parse(e.v) : e.v; }
  async getWithMetadata(k: string) { const e = this.m.get(k); return { value: e ? e.v : null, metadata: e?.meta }; }
  async put(k: string, v: any, o?: any) { this.writes++; this.m.set(k, { v, meta: o?.metadata }); }
  async delete(k: string) { this.m.delete(k); }
}
const SECRET = 'correct-horse-battery-staple-1234';
const mk = () => ({ GROANYARD: new FakeKV(), ADMIN_SECRET: SECRET });
const m4a = (n = 64) => { const u = new Uint8Array(n); u.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70]); u[40] = n; return u; };
const call = (env: any, method: string, path: string, body?: BodyInit, secret: string | null = SECRET, extra: Record<string, string> = {}) =>
  worker.fetch(new Request('https://snd.test' + path, { method, body, headers: { ...(secret ? { authorization: 'Bearer ' + secret } : {}), ...extra } }), env);

describe('optional shared-sounds worker (free Cloudflare tier)', () => {
  it('serves an empty public manifest with no secret needed', async () => {
    const r = await call(mk(), 'GET', '/manifest', undefined, null);
    expect(r.status).toBe(200); expect(await r.json()).toEqual({ rev: 0, files: [] });
  });
  it('refuses writes without the right secret, and when no secret is configured', async () => {
    const env = mk();
    expect((await call(env, 'PUT', '/sounds/gun_m1911_fire/gun_m1911_fire_01.m4a', m4a(), null)).status).toBe(401);
    expect((await call(env, 'PUT', '/sounds/gun_m1911_fire/gun_m1911_fire_01.m4a', m4a(), 'wrong')).status).toBe(401);
    expect((await call(env, 'POST', '/verify', undefined, SECRET)).status).toBe(200);
    expect((await call({ GROANYARD: env.GROANYARD }, 'POST', '/verify', undefined, SECRET)).status).toBe(503);
    expect((await call({ GROANYARD: env.GROANYARD, ADMIN_SECRET: 'short' }, 'POST', '/verify', undefined, 'short')).status).toBe(503);
    expect(env.GROANYARD.writes).toBe(0);
  });
  it('validates slot, name, size and the real file type', async () => {
    const env = mk();
    expect((await call(env, 'PUT', '/sounds/Bad..Slot/a_01.m4a', m4a())).status).toBe(400);
    expect((await call(env, 'PUT', '/sounds/gun_a/a_01.exe', m4a())).status).toBe(400);
    expect((await call(env, 'PUT', '/sounds/gun_a/a_01.m4a', new Uint8Array(64).fill(7))).status).toBe(400); // not really m4a
    expect((await call(env, 'PUT', '/sounds/gun_a/a_01.m4a', new Uint8Array(LIMITS.fileBytes + 1))).status).toBe(400);
    expect(sniff('mp3', new Uint8Array([0x49, 0x44, 0x33, 3, ...new Array(20).fill(0)]))).toBe(true);
    expect(sniff('wav', new TextEncoder().encode('RIFF....WAVEfmt xxxxxxxx'))).toBe(true);
    expect(sniff('ogg', new TextEncoder().encode('OggS' + 'x'.repeat(20)))).toBe(true);
    expect(env.GROANYARD.writes).toBe(0);
  });
  it('publishes, lists in the manifest, serves the bytes, replaces, and removes (2 KV writes per publish)', async () => {
    const env = mk(), kv = env.GROANYARD as FakeKV;
    const up = await call(env, 'PUT', '/sounds/gun_m1911_fire/gun_m1911_fire_01.m4a', m4a(100));
    expect(up.status).toBe(200); const e: any = await up.json();
    expect(e.slot).toBe('gun_m1911_fire'); expect(e.size).toBe(100); expect(e.id).toMatch(/^[0-9a-f]{16}$/); expect(kv.writes).toBe(2);
    const man: any = await (await call(env, 'GET', '/manifest', undefined, null)).json();
    expect(man.rev).toBe(1); expect(man.files).toHaveLength(1);
    const f = await call(env, 'GET', `/file/gun_m1911_fire/gun_m1911_fire_01.m4a?v=${e.id}`, undefined, null);
    expect(f.status).toBe(200); expect(f.headers.get('cache-control')).toContain('immutable'); expect(f.headers.get('content-type')).toBe('audio/mp4');
    expect((await f.arrayBuffer()).byteLength).toBe(100);
    // replacing the same name changes the id and keeps one entry
    const e2: any = await (await call(env, 'PUT', '/sounds/gun_m1911_fire/gun_m1911_fire_01.m4a', m4a(120))).json();
    expect(e2.id).not.toBe(e.id);
    expect(((await (await call(env, 'GET', '/manifest', undefined, null)).json()) as any).files).toHaveLength(1);
    await call(env, 'PUT', '/sounds/gun_m1911_fire/gun_m1911_fire_02.m4a', m4a(90));
    expect((await call(env, 'DELETE', '/sounds/gun_m1911_fire/gun_m1911_fire_02.m4a')).status).toBe(200);
    expect(((await (await call(env, 'DELETE', '/sounds/gun_m1911_fire')).json()) as any).removed).toBe(1);
    expect(((await (await call(env, 'GET', '/manifest', undefined, null)).json()) as any).files).toHaveLength(0);
    expect((await call(env, 'GET', '/file/gun_m1911_fire/gun_m1911_fire_01.m4a', undefined, null)).status).toBe(404);
  });
  it('delete-everything needs an explicit confirm header; per-slot file cap holds', async () => {
    const env = mk();
    for (let i = 1; i <= LIMITS.perSlot; i++) expect((await call(env, 'PUT', `/sounds/s/s_${String(i).padStart(2, '0')}.m4a`, m4a())).status).toBe(200);
    expect((await call(env, 'PUT', '/sounds/s/s_99.m4a', m4a())).status).toBe(413);
    expect((await call(env, 'DELETE', '/sounds')).status).toBe(400);
    expect(((await (await call(env, 'DELETE', '/sounds', undefined, SECRET, { 'x-confirm': 'all' })).json()) as any).removed).toBe(LIMITS.perSlot);
  });
});
