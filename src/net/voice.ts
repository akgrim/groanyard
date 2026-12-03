/* Push-to-talk voice for online co-op. Audio rides on its OWN WebRTC peer connections (PeerJS media
   calls), never on the game's data channels, and nothing here runs inside the sim tick.
   Star layout, same as the game: a client calls the host with its mic; the host plays every client
   and relays each one on to the other clients (2-4 players), and calls every client with its own mic.
   Opus, mono, ~20 kbps, in-band FEC + DTX; echo cancellation, noise suppression and auto gain on the mic.
   The mic is only asked for on the first WALKIE press. A gate (gain 0/1) keys the mic, and a short
   burst of filtered static marks the start and end of each transmission, for the talker and listeners. */

export const VOICE_KBPS = 20;
export interface VoiceMeta { name: string; relay?: boolean }

/** Pin Opus to mono, low bitrate, FEC and DTX in an SDP (offer or answer). Pure; unit-tested. */
export function opusSdp(sdp: string, kbps = VOICE_KBPS): string {
  const m = /a=rtpmap:(\d+) opus\/48000/i.exec(sdp); if (!m) return sdp;
  const pt = m[1], eol = sdp.includes('\r\n') ? '\r\n' : '\n';
  const want: Record<string, string> = { minptime: '10', useinbandfec: '1', usedtx: '1', stereo: '0', 'sprop-stereo': '0', maxaveragebitrate: String(kbps * 1000), maxplaybackrate: '24000' };
  const merge = (cur: string) => {
    const kv = new Map<string, string>();
    for (const p of cur.split(';')) { const [k, v] = p.split('='); if (k && k.trim()) kv.set(k.trim(), (v ?? '').trim()); }
    for (const [k, v] of Object.entries(want)) kv.set(k, v);
    return [...kv].map(([k, v]) => (v === '' ? k : `${k}=${v}`)).join(';');
  };
  const out: string[] = []; let hasFmtp = false, inAudio = false, bDone = false;
  const lines = sdp.split(eol);
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.startsWith('m=')) { inAudio = l.startsWith('m=audio'); bDone = false; }
    if (inAudio && l.startsWith('b=AS:')) continue; // replaced below
    if (l.startsWith(`a=fmtp:${pt} `)) { out.push(`a=fmtp:${pt} ` + merge(l.slice(`a=fmtp:${pt} `.length))); hasFmtp = true; continue; }
    out.push(l);
    if (inAudio && !bDone && l.startsWith('c=')) { out.push(`b=AS:${kbps + 4}`); bDone = true; }
    if (l.startsWith(`a=rtpmap:${pt} `) && !lines.some(x => x.startsWith(`a=fmtp:${pt} `))) { out.push(`a=fmtp:${pt} ` + merge('')); hasFmtp = true; }
  }
  return hasFmtp ? out.join(eol) : sdp;
}

/** Talking detector with hysteresis and a short hang time so words don't flicker the icon. */
export class LevelMeter {
  on = false; private lastLoud = -1e9;
  constructor(private up = 0.035, private down = 0.018, private hangMs = 350) {}
  push(level: number, now: number): boolean {
    if (level >= this.up) { this.on = true; this.lastLoud = now; }
    else if (level >= this.down && this.on) this.lastLoud = now;
    else if (this.on && now - this.lastLoud > this.hangMs) this.on = false;
    return this.on;
  }
}

export type PttState = 'off' | 'asking' | 'idle' | 'talking' | 'denied' | 'unsupported';
/** Push-to-talk state: the first press asks for the mic; a release while asking cancels the talk. */
export class Ptt {
  state: PttState = 'off'; held = false;
  onKey: (on: boolean) => void = () => {};
  onMessage: (msg: string) => void = () => {};
  constructor(private getMic: () => Promise<unknown>) {}
  async press() {
    this.held = true;
    if (this.state === 'talking' || this.state === 'asking') return;
    if (this.state === 'off' || this.state === 'denied') {
      this.state = 'asking';
      try { await this.getMic(); this.state = 'idle'; }
      catch (e) {
        const name = (e as any)?.name || '';
        this.state = name === 'NotSupportedError' || name === 'TypeError' ? 'unsupported' : 'denied';
        this.onMessage(this.state === 'unsupported' ? 'Voice chat needs a microphone and a secure (https) page.' : 'Microphone blocked: allow the mic for this site in your browser settings to use the walkie.');
        return;
      }
      if (!this.held) return; // let go while the permission prompt was up
    }
    if (this.state === 'unsupported') { this.onMessage('Voice chat is not available on this device.'); return; }
    this.state = 'talking'; this.onKey(true);
  }
  release() {
    this.held = false;
    if (this.state === 'talking') { this.state = 'idle'; this.onKey(false); }
  }
}

// ---------------- transport ----------------
export interface VoiceCall { close(): void; pc(): RTCPeerConnection | null }
export interface VoiceWire {
  me: string;
  /** who I send to: the host sends to every client, a client only to the host */
  targets(): string[];
  call(to: string, stream: MediaStream, meta: VoiceMeta): VoiceCall;
  onCall(cb: (from: string, meta: VoiceMeta, stream: MediaStream) => void): void;
  /** every live media connection (for stats / tests) */
  pcs(): RTCPeerConnection[];
  close(): void;
}

/** PeerJS media calls over the existing Peer (separate RTCPeerConnections from the data links). */
export function peerWire(peer: any, targets: () => string[]): VoiceWire {
  const xf = (s: string) => opusSdp(s);
  const calls = new Set<any>();
  let handler: (from: string, meta: VoiceMeta, stream: MediaStream) => void = () => {};
  const onIncoming = (c: any) => {
    calls.add(c);
    c.answer(undefined, { sdpTransform: xf });
    c.on('stream', (s: MediaStream) => handler(c.peer, (c.metadata || { name: '?' }) as VoiceMeta, s));
    c.on('close', () => calls.delete(c)); c.on('error', () => calls.delete(c));
  };
  peer.on('call', onIncoming);
  return {
    me: peer.id, targets,
    call(to, stream, meta) {
      const c = peer.call(to, stream, { metadata: meta, sdpTransform: xf }); calls.add(c);
      c.on('close', () => calls.delete(c)); c.on('error', () => calls.delete(c));
      return { close: () => { try { c.close(); } catch { /* gone */ } }, pc: () => c.peerConnection || null };
    },
    onCall(cb) { handler = cb; },
    pcs: () => [...calls].map(c => c.peerConnection).filter(Boolean),
    close() { peer.off?.('call', onIncoming); for (const c of calls) { try { c.close(); } catch { /* gone */ } } calls.clear(); }
  };
}

/** Same-browser wire for automated tests (?net=local): real RTCPeerConnections, signalled over a BroadcastChannel. */
export function localWire(code: string, me: string, targets: () => string[]): VoiceWire {
  const ch = new BroadcastChannel('groanyard-voice-' + code);
  const pcs = new Map<string, RTCPeerConnection>();
  let handler: (from: string, meta: VoiceMeta, stream: MediaStream) => void = () => {};
  const post = (to: string, m: any) => ch.postMessage({ from: me, to, ...m });
  // handle signalling strictly in order: ICE that overtakes its offer/answer would otherwise be dropped
  let q: Promise<void> = Promise.resolve();
  ch.onmessage = e => { q = q.then(() => handle(e)).catch(() => {}); };
  const handle = async (e: MessageEvent) => {
    const d = e.data; if (!d || d.to !== me) return;
    if (d.kind === 'offer') {
      const pc = new RTCPeerConnection(); pcs.set(d.id, pc);
      pc.onicecandidate = ev => { if (ev.candidate) post(d.from, { kind: 'ice', id: d.id, c: ev.candidate.toJSON() }); };
      pc.ontrack = ev => handler(d.from, d.meta, ev.streams[0] || new MediaStream([ev.track]));
      await pc.setRemoteDescription({ type: 'offer', sdp: d.sdp });
      const ans = await pc.createAnswer(); ans.sdp = opusSdp(ans.sdp || ''); await pc.setLocalDescription(ans);
      post(d.from, { kind: 'answer', id: d.id, sdp: ans.sdp });
    } else if (d.kind === 'answer') { await pcs.get(d.id)?.setRemoteDescription({ type: 'answer', sdp: d.sdp }); }
    else if (d.kind === 'ice') { try { await pcs.get(d.id)?.addIceCandidate(d.c); } catch (err) { ((window as any).__iceErr ||= []).push(String(err)); } }
  };
  return {
    me, targets,
    call(to, stream, meta) {
      const id = me + '>' + to + ':' + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
      const pc = new RTCPeerConnection(); pcs.set(id, pc);
      for (const t of stream.getAudioTracks()) pc.addTrack(t, stream);
      pc.onicecandidate = ev => { if (ev.candidate) post(to, { kind: 'ice', id, c: ev.candidate.toJSON() }); };
      (async () => { const off = await pc.createOffer(); off.sdp = opusSdp(off.sdp || ''); await pc.setLocalDescription(off); post(to, { kind: 'offer', id, sdp: off.sdp, meta }); })();
      return { close: () => { pc.close(); pcs.delete(id); }, pc: () => pc };
    },
    onCall(cb) { handler = cb; },
    pcs: () => [...pcs.values()],
    close() { for (const pc of pcs.values()) pc.close(); pcs.clear(); ch.close(); }
  };
}

/** Test-only wire (?net=local&voicewire=bus): hands the MediaStream itself to a sibling window through the shared opener.
 *  Used where the browser may not open UDP sockets (managed WebRTC policy), so the PTT/gate/meter/relay/UI path is still exercised. */
export function busWire(me: string, targets: () => string[]): VoiceWire {
  const root: any = (window.opener && !window.opener.closed ? window.opener : window);
  const bus: Record<string, (from: string, meta: VoiceMeta, s: MediaStream) => void> = (root.__gyVoiceBus ||= {});
  let handler: (from: string, meta: VoiceMeta, stream: MediaStream) => void = () => {};
  bus[me] = (from, meta, st) => handler(from, meta, st);
  return {
    me, targets,
    call(to, stream, meta) { setTimeout(() => bus[to]?.(me, meta, stream), 30); return { close: () => {}, pc: () => null }; },
    onCall(cb) { handler = cb; },
    pcs: () => [],
    close() { delete bus[me]; }
  };
}

// ---------------- the voice session ----------------
interface Remote { from: string; meta: VoiceMeta; stream: MediaStream; audio: HTMLAudioElement; meter: LevelMeter; an: AnalyserNode | null; buf: Float32Array }

export class Voice {
  ptt: Ptt; muted = false; talkingNames = new Set<string>();
  private ctx: AudioContext | null = null; private gate: GainNode | null = null; private out: MediaStreamAudioDestinationNode | null = null;
  private mic: MediaStream | null = null; private sent = new Map<string, VoiceCall>(); private relays = new Map<string, VoiceCall>();
  private remotes: Remote[] = []; private timer: any = 0;
  stats = { calls: 0, received: 0, relayed: 0, clicks: 0 };
  onChange: () => void = () => {};

  constructor(private wire: VoiceWire, private role: 'host' | 'client', private myName: string) {
    this.ptt = new Ptt(() => this.openMic());
    this.ptt.onKey = on => this.key(on);
    wire.onCall((from, meta, stream) => this.incoming(from, meta, stream));
    this.timer = setInterval(() => this.poll(), 60);
  }
  private audioCtx() {
    if (!this.ctx) { const AC = (window as any).AudioContext || (window as any).webkitAudioContext; this.ctx = new AC({ latencyHint: 'interactive' }); }
    if (this.ctx!.state === 'suspended') this.ctx!.resume().catch(() => {});
    return this.ctx!;
  }
  private async openMic() {
    if (this.mic) return;
    if (!navigator.mediaDevices?.getUserMedia) { const e = new Error('no mic'); (e as any).name = 'NotSupportedError'; throw e; }
    const ctx = this.audioCtx(); // created inside the press gesture so audio can start on phones
    this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false });
    const src = ctx.createMediaStreamSource(this.mic);
    this.gate = ctx.createGain(); this.gate.gain.value = 0;
    this.out = ctx.createMediaStreamDestination(); this.out.channelCount = 1;
    src.connect(this.gate).connect(this.out);
    this.sendToTargets();
  }
  /** Send my (gated) mic to everyone I should talk to; called on first press and when players join. */
  sendToTargets() {
    if (!this.out) return;
    for (const t of this.wire.targets()) {
      if (this.sent.has(t)) continue;
      const c = this.wire.call(t, this.out.stream, { name: this.myName }); this.sent.set(t, c); this.stats.calls++;
      this.capBitrate(c);
    }
    for (const [t, c] of this.sent) if (!this.wire.targets().includes(t)) { c.close(); this.sent.delete(t); }
  }
  private capBitrate(c: VoiceCall) {
    let tries = 0;
    const go = () => {
      const pc = c.pc(); if (!pc) { if (++tries < 20) setTimeout(go, 250); return; }
      const s = pc.getSenders().find(x => x.track?.kind === 'audio');
      if (!s) { if (++tries < 20) setTimeout(go, 250); return; }
      try { const p = s.getParameters(); if (!p.encodings || !p.encodings.length) p.encodings = [{}]; p.encodings[0].maxBitrate = VOICE_KBPS * 1000; s.setParameters(p).catch(() => {}); } catch { /* older browsers: SDP cap still applies */ }
    };
    go();
  }
  private click(start: boolean) {
    const ctx = this.ctx; if (!ctx) return;
    const n = Math.floor(ctx.sampleRate * (start ? 0.07 : 0.11)), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2) * 0.5;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = start ? 2400 : 1600; bp.Q.value = 0.8;
    src.connect(bp); bp.connect(ctx.destination); if (this.out) bp.connect(this.out); // the talker and the listeners both hear it
    src.start(); this.stats.clicks++;
  }
  private key(on: boolean) {
    const g = this.gate, ctx = this.ctx; if (!g || !ctx) return;
    const t = ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    if (on) { this.click(true); g.gain.setTargetAtTime(1, t + 0.06, 0.01); }
    else { g.gain.setTargetAtTime(0, t, 0.01); setTimeout(() => this.click(false), 20); }
    this.refresh();
  }
  private incoming(from: string, meta: VoiceMeta, stream: MediaStream) {
    this.stats.received++;
    const audio = document.createElement('audio'); audio.autoplay = true; (audio as any).playsInline = true; audio.srcObject = stream; audio.muted = this.muted;
    audio.style.display = 'none'; document.body.appendChild(audio); audio.play().catch(() => {});
    let an: AnalyserNode | null = null;
    try { const ctx = this.audioCtx(); an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(stream).connect(an); } catch { /* no meter: icon from relay only */ }
    this.remotes = this.remotes.filter(r => !(r.from === from && r.meta.name === meta.name));
    this.remotes.push({ from, meta, stream, audio, meter: new LevelMeter(), an, buf: new Float32Array(512) });
    // host: pass each client's voice on to the other clients
    if (this.role === 'host' && !meta.relay) {
      for (const t of this.wire.targets()) {
        if (t === from) continue;
        const k = meta.name + '>' + t; this.relays.get(k)?.close();
        const c = this.wire.call(t, stream, { name: meta.name, relay: true }); this.relays.set(k, c); this.stats.relayed++; this.capBitrate(c);
      }
    }
  }
  /** Host: a player joined after someone already talked — relay existing voices to them too. */
  relayToNew() {
    if (this.role !== 'host') return;
    for (const r of this.remotes) if (!r.meta.relay) for (const t of this.wire.targets()) {
      const k = r.meta.name + '>' + t; if (t === r.from || this.relays.has(k)) continue;
      const c = this.wire.call(t, r.stream, { name: r.meta.name, relay: true }); this.relays.set(k, c); this.stats.relayed++;
    }
    this.sendToTargets();
  }
  private poll() {
    const now = performance.now(); let changed = false;
    for (const r of this.remotes) {
      if (!r.an) continue;
      r.an.getFloatTimeDomainData(r.buf as any);
      let sum = 0; for (let i = 0; i < r.buf.length; i++) sum += r.buf[i] * r.buf[i];
      const was = r.meter.on, on = r.meter.push(Math.sqrt(sum / r.buf.length), now);
      if (was !== on) changed = true;
    }
    if (changed) this.refresh();
  }
  private refresh() {
    const s = new Set<string>();
    if (this.ptt.state === 'talking') s.add(this.myName);
    for (const r of this.remotes) if (r.meter.on && !this.muted) s.add(r.meta.name);
    this.talkingNames = s; this.onChange();
  }
  setMuted(m: boolean) { this.muted = m; for (const r of this.remotes) r.audio.muted = m; this.refresh(); }
  isTalking(name: string) { return this.talkingNames.has(name); }
  pcs(): RTCPeerConnection[] { return this.wire.pcs(); }
  remoteNames(): string[] { return this.remotes.map(r => r.meta.name); }
  close() {
    clearInterval(this.timer); this.ptt.release();
    for (const c of this.sent.values()) c.close(); for (const c of this.relays.values()) c.close();
    for (const r of this.remotes) { r.audio.srcObject = null; r.audio.remove(); }
    this.remotes = []; this.sent.clear(); this.relays.clear();
    this.mic?.getTracks().forEach(t => t.stop()); this.mic = null;
    this.wire.close(); this.ctx?.close().catch(() => {}); this.ctx = null;
    this.talkingNames.clear(); this.onChange();
  }
}
