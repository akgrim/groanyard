/* Placeholder sound: tiny synthesized blips made live with WebAudio (no files).
   Later, real sound files can be dropped in the same way as art (by name). */
let ctx: AudioContext | null = null, master: GainNode | null = null, muted = false;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new AudioContext(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.35; master.connect(ctx.destination); } catch { ctx = null; }
}
export function setMuted(m: boolean) { muted = m; if (master) master.gain.value = m ? 0 : 0.35; }
export function isMuted() { return muted; }
function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.3, slide = 0) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur: number, vol = 0.3, hp = 600) {
  if (!ctx || !master || muted) return;
  const t = ctx.currentTime, n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
let lastShot = 0;
export function play(name: string, arg?: string) {
  if (!ctx) return;
  const now = performance.now();
  switch (name) {
    case 'shot': if (now - lastShot < 35) return; lastShot = now;
      if (arg === 'shotgun' || arg === 'boom') noise(0.18, 0.4, 200); else if (arg === 'zap') tone(900, 0.12, 'sawtooth', 0.15, 0.3); else noise(0.07, 0.25, 900);
      break;
    case 'hit': tone(180, 0.05, 'square', 0.08); break;
    case 'kill': tone(140, 0.18, 'sawtooth', 0.12, 0.4); break;
    case 'tear': noise(0.12, 0.2, 300); break;
    case 'board': tone(320, 0.06, 'square', 0.12); break;
    case 'buy': tone(660, 0.08, 'triangle', 0.2); setTimeout(() => tone(990, 0.1, 'triangle', 0.2), 70); break;
    case 'deny': tone(120, 0.15, 'square', 0.15); break;
    case 'round': tone(110, 0.8, 'sawtooth', 0.15, 0.5); break;
    case 'roundEnd': tone(330, 0.3, 'triangle', 0.15, 1.5); break;
    case 'power': tone(80, 0.6, 'sawtooth', 0.2, 4); break;
    case 'pickup': tone(880, 0.25, 'triangle', 0.2, 1.6); break;
    case 'hurt': tone(90, 0.15, 'square', 0.2, 0.6); break;
    case 'boom': noise(0.4, 0.45, 80); break;
    case 'reload': tone(500, 0.04, 'square', 0.08); break;
    case 'groan': tone(70 + Math.random() * 30, 0.5, 'sawtooth', 0.04, 0.8); break;
  }
}
