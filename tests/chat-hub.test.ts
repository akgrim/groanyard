import { describe, it, expect } from 'vitest';
import { cleanChat, isBad, maskProfanity, RateBucket, CHAT_MAX } from '../src/net/chatfilter';
import { HubCore, trimLog, HUB_HISTORY, HUB_MAX, HUB_TIMEOUT_MS } from '../src/net/hubcore';

describe('chat filter (M)', () => {
  it('trims, collapses, strips control chars, caps length', () => {
    expect(cleanChat('   hi \n\n  there\u0000\u200b  ')).toBe('hi there');
    expect(cleanChat('   ')).toBe('');
    expect(cleanChat(42)).toBe('');
    expect(cleanChat('x'.repeat(500)).length).toBe(CHAT_MAX);
  });
  it('masks profanity incl. leetspeak and endings, leaves innocent words', () => {
    for (const w of ['fuck', 'FUCKING', 'sh1t', 'b!tch', 'wankers', 'fuuuuck', 'a$$hole']) expect(isBad(w), w).toBe(true);
    for (const w of ['cocktail', 'Dickens', 'grape', 'class', 'hello', 'assassin', 'shitake'.replace('shit', 'shi')]) expect(isBad(w), w).toBe(false);
    expect(maskProfanity('well fuck that')).toBe('well f*** that');
  });
  it('rate limits: burst of 3, then one per 3 s', () => {
    const b = new RateBucket(3, 3000, 0);
    expect([b.take(0), b.take(0), b.take(0), b.take(0)]).toEqual([true, true, true, false]);
    expect(b.waitMs(1000)).toBeGreaterThan(0);
    expect(b.take(3100)).toBe(true);
    expect(b.take(3200)).toBe(false);
  });
});

describe('chat + online hub (M, L)', () => {
  const mk = () => { let t = 1000; const local: any[] = []; const hub = new HubCore('Host', m => local.push(m), () => t); return { hub, local, tick: (ms: number) => { t += ms; } }; };
  it('relays filtered chat to everyone, keeps recent history, counts members', () => {
    const { hub, local } = mk();
    const a: any[] = [], b: any[] = [];
    hub.join('a', m => a.push(m)); hub.handle('a', { t: 'hi', name: 'Ann' });
    expect(hub.count()).toBe(2);
    hub.handle('a', { t: 'say', x: '  hello   shit ' });
    hub.join('b', m => b.push(m));
    expect(b[0]).toEqual({ t: 'hist', m: [{ n: 'Ann', x: 'hello s***', at: 1000 }] });
    expect(local.filter(m => m.t === 'count').pop().n).toBe(3);
    expect(hub.say('hi all')).toBe(true);
    expect(a.filter(m => m.t === 'msg').map(m => m.m.x)).toEqual(['hello s***', 'hi all']);
    hub.leave('a'); expect(hub.count()).toBe(2);
    let full = 0; for (let i = 0; i < 70; i++) { hub.join('x' + i, m => { if (m.t === 'full') full++; }); }
    expect(full).toBeGreaterThan(0);
    expect(hub.count()).toBe(HUB_MAX);
    for (let i = 0; i < 40; i++) hub.members.get('x' + i) && hub.handle('x' + i, { t: 'say', x: 'm' + i });
    expect(hub.hist.length).toBe(Math.min(HUB_HISTORY, 42));
    const big = Array.from({ length: 150 }, (_, i) => ({ n: 'A', x: 'm' + i, at: i }));
    expect(trimLog(big.slice()).length).toBe(100);
    expect(trimLog(big.slice())[99].x).toBe('m149');
    const fat = Array.from({ length: 90 }, (_, i) => ({ n: 'A', x: 'x'.repeat(20000), at: i }));
    expect(JSON.stringify(trimLog(fat)).length).toBeLessThanOrEqual(1 << 20);
  });
  it('hub enforces the rate limit and rejects junk', () => {
    const { hub } = mk(); const a: any[] = [];
    hub.join('a', m => a.push(m));
    for (let i = 0; i < 6; i++) hub.handle('a', { t: 'say', x: 'spam ' + i });
    expect(hub.hist.length).toBe(3);
    expect(a.some(m => m.t === 'slow')).toBe(true);
    hub.handle('a', { t: 'say', x: { evil: 1 } }); hub.handle('a', null); hub.handle('zz', { t: 'say', x: 'not joined' });
    expect(hub.hist.length).toBe(3);
  });
  it('drops members that go silent', () => {
    const { hub, tick } = mk();
    hub.join('a', () => {}); hub.join('b', () => {});
    tick(HUB_TIMEOUT_MS - 1000); hub.handle('b', { t: 'ping' }); tick(2000); hub.sweep();
    expect([...hub.members.keys()]).toEqual(['b']);
  });
});
