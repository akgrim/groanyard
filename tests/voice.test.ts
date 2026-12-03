import { describe, it, expect } from 'vitest';
import { opusSdp, LevelMeter, Ptt, VOICE_KBPS } from '../src/net/voice';

const OFFER = ['v=0', 'o=- 1 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'm=audio 9 UDP/TLS/RTP/SAVPF 111 63 9 0', 'c=IN IP4 0.0.0.0', 'a=rtcp:9 IN IP4 0.0.0.0',
  'a=rtpmap:111 opus/48000/2', 'a=rtcp-fb:111 transport-cc', 'a=fmtp:111 minptime=10;useinbandfec=1;stereo=1', 'a=rtpmap:63 red/48000/2', 'a=rtpmap:9 G722/8000', ''].join('\r\n');

describe('voice: Opus SDP', () => {
  it('forces mono, ~20 kbps, FEC and DTX, keeps other params, adds a bandwidth line', () => {
    const out = opusSdp(OFFER);
    const f = out.split('\r\n').find(l => l.startsWith('a=fmtp:111 '))!;
    expect(f).toContain('stereo=0'); expect(f).toContain('sprop-stereo=0'); expect(f).toContain('usedtx=1'); expect(f).toContain('useinbandfec=1');
    expect(f).toContain(`maxaveragebitrate=${VOICE_KBPS * 1000}`); expect(f).not.toContain('stereo=1');
    expect(VOICE_KBPS).toBeGreaterThanOrEqual(16); expect(VOICE_KBPS).toBeLessThanOrEqual(24);
    expect(out).toContain(`b=AS:${VOICE_KBPS + 4}`);
    expect(out.split('\r\n').filter(l => l.startsWith('a=fmtp:111')).length).toBe(1);
    expect(out.endsWith('\r\n')).toBe(true);
  });
  it('is idempotent and adds an fmtp line when there was none', () => {
    expect(opusSdp(opusSdp(OFFER))).toBe(opusSdp(OFFER));
    const bare = OFFER.replace('a=fmtp:111 minptime=10;useinbandfec=1;stereo=1\r\n', '');
    const out = opusSdp(bare);
    expect(out).toMatch(/a=rtpmap:111 opus\/48000\/2\r\na=fmtp:111 [^\r]*maxaveragebitrate=20000/);
  });
  it('leaves an SDP without Opus alone', () => { const s = 'v=0\r\nm=audio 9 RTP 0\r\na=rtpmap:0 PCMU/8000\r\n'; expect(opusSdp(s)).toBe(s); });
});

describe('voice: talking detector', () => {
  it('turns on when loud, holds through short gaps, turns off after the hang time', () => {
    const m = new LevelMeter(0.035, 0.018, 350);
    expect(m.push(0.01, 0)).toBe(false);
    expect(m.push(0.1, 100)).toBe(true);
    expect(m.push(0.005, 300)).toBe(true);   // within hang
    expect(m.push(0.02, 600)).toBe(true);    // soft speech keeps it up
    expect(m.push(0.0, 900)).toBe(true);
    expect(m.push(0.0, 1000)).toBe(false);   // 400 ms of quiet
    expect(m.push(0.02, 1100)).toBe(false);  // below the on threshold
  });
});

describe('voice: push-to-talk', () => {
  const flush = () => new Promise(r => setTimeout(r, 0));
  it('asks for the mic on the first press only, then keys instantly', async () => {
    let asks = 0; const keys: boolean[] = [];
    const p = new Ptt(async () => { asks++; }); p.onKey = k => keys.push(k);
    await p.press(); expect(p.state).toBe('talking'); p.release();
    await p.press(); p.release(); await p.press(); p.release();
    expect(asks).toBe(1); expect(keys).toEqual([true, false, true, false, true, false]); expect(p.state).toBe('idle');
  });
  it('mic denied: a clear message, no talking, and the next press asks again', async () => {
    let n = 0; const msgs: string[] = [];
    const p = new Ptt(async () => { n++; if (n === 1) { const e = new Error('no'); (e as any).name = 'NotAllowedError'; throw e; } });
    p.onMessage = m => msgs.push(m);
    await p.press(); p.release();
    expect(p.state).toBe('denied'); expect(msgs[0]).toMatch(/Microphone blocked/);
    await p.press(); expect(p.state).toBe('talking');
  });
  it('letting go while the permission prompt is up does not leave the mic keyed', async () => {
    let grant!: () => void; const keys: boolean[] = [];
    const p = new Ptt(() => new Promise<void>(r => { grant = r; })); p.onKey = k => keys.push(k);
    const pr = p.press(); p.release(); grant(); await pr; await flush();
    expect(p.state).toBe('idle'); expect(keys).toEqual([]);
  });
  it('no mic support: says so instead of failing silently', async () => {
    const msgs: string[] = []; const p = new Ptt(async () => { const e = new Error('x'); (e as any).name = 'NotSupportedError'; throw e; });
    p.onMessage = m => msgs.push(m); await p.press();
    expect(p.state).toBe('unsupported'); expect(msgs[0]).toMatch(/microphone/i);
  });
});
