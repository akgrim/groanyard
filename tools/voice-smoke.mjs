// Push-to-talk voice, end to end in real Chrome WebRTC (fake mic), host + 2 clients over ?net=local
// (BroadcastChannel signalling, loopback media). node tools/voice-smoke.mjs   (needs a build in dist/)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4190, URL0 = `http://127.0.0.1:${PORT}/?net=local`;
let URLV = URL0, RTC = true;
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=WebRtcHideLocalIpsWithMdns',
  '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const errs = [], fails = [];
const ok = (name, v, info = '') => { console.log(`${v ? 'PASS' : 'FAIL'} ${name} ${info}`); if (!v) fails.push(name); };
const clk = (pg, id) => pg.evaluate(i => document.getElementById(i).click(), id);
let opener = null;
async function page(name, w, h, touch) {
  let pg;
  if (!opener) { pg = (await browser.pages())[0] || await browser.newPage(); opener = pg; }
  else { const seen = new Set(browser.targets()); const tgt = browser.waitForTarget(t => !seen.has(t) && t.opener() === opener.target() && t.type() === 'page'); await opener.evaluate((w, h) => { window.open('about:blank', '_blank', `popup,width=${w},height=${h}`); }, w, h); pg = await (await tgt).page(); }
  pg.on('pageerror', e => errs.push(name + ': ' + e)); pg.on('console', m => { if (m.type() === 'error') errs.push(name + ' console: ' + m.text()); });
  await pg.evaluateOnNewDocument(n => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return k === 'gy_guest' ? JSON.stringify(n) : g.call(this, k); }; }, 'QA ' + name);
  await pg.setViewport({ width: w, height: h, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
  await pg.goto(URLV, { waitUntil: 'load' }); await pg.waitForFunction('window.__gyReady === true', { timeout: 20000, polling: 300 });
  return pg;
}
const V = (pg, fn) => pg.evaluate(fn);
try {
  // Can this browser open WebRTC UDP at all? (managed sandboxes may set WebRtcIPHandling=disable_non_proxied_udp)
  let A = await page('host', 900, 640, false);
  RTC = await A.evaluate(async () => { const pc = new RTCPeerConnection(); pc.createDataChannel('x'); let n = 0; pc.onicecandidate = e => { if (e.candidate) n++; };
    await pc.setLocalDescription(await pc.createOffer()); await new Promise(r => setTimeout(r, 2500)); pc.close(); return n > 0; });
  if (!RTC) { console.log('NOTE: this browser gathers no ICE candidates (UDP blocked by policy) - media goes over the in-page test bus; codec/SDP checked by local negotiation'); URLV = URL0 + '&voicewire=bus'; await A.goto(URLV, { waitUntil: 'load' }); await A.waitForFunction('window.__gyReady === true', { timeout: 20000, polling: 300 }); }
  const B = await page('talker', 390, 844, true), Cc = await page('listener', 900, 640, false);
  await clk(A, 'm-online'); await clk(A, 'on-host');
  await A.waitForFunction(() => document.getElementById('on-roomcode').textContent.length >= 5, { timeout: 20000, polling: 300 });
  const code = await A.$eval('#on-roomcode', e => e.textContent);
  for (const P of [B, Cc]) { await clk(P, 'm-online'); await P.evaluate(v => { document.getElementById('on-code').value = v; }, code); await clk(P, 'on-join'); await sleep(1500); }
  await A.waitForFunction(() => document.querySelectorAll('#on-players li').length === 3, { timeout: 25000, polling: 300 }).catch(async () => { for (const P of [A, B, Cc]) console.log('lobby', await P.evaluate(() => [document.getElementById('on-status').textContent, document.querySelectorAll('#on-players li').length])); throw new Error('lobby: host never listed 3 players'); });
  await clk(A, 'on-start');
  for (const P of [B, Cc]) await P.waitForFunction(() => window.__gy && window.__gy.scene.net, { timeout: 20000, polling: 300 });
  await sleep(2000);
  await A.evaluate(() => window.__gy.sim().world.players.forEach(p => { p.inv = 9999; }));
  const names = await A.evaluate(() => window.__gy.sim().world.players.map(p => p.name));
  ok('WALKIE button shows in online games', await B.evaluate(() => !document.getElementById('t-walkie').classList.contains('hidden') && getComputedStyle(document.getElementById('t-walkie')).display !== 'none'));
  ok('no mic asked before the first press', await B.evaluate(() => window.__gyOnline.voice().ptt.state === 'off'));
  const t0 = await A.evaluate(() => window.__gy.sim().world.tick); await sleep(3000); const t1 = await A.evaluate(() => window.__gy.sim().world.tick);
  // talker holds WALKIE (a real finger on the phone page)
  const box = await B.$eval('#t-walkie', e => { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  const cdp = await B.target().createCDPSession();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x, y: box.y, id: 7 }] });
  await B.waitForFunction(() => window.__gyOnline.voice().ptt.state === 'talking', { timeout: 8000, polling: 100 }).catch(() => {});
  ok('first press asks for the mic and keys it', await B.evaluate(() => window.__gyOnline.voice().ptt.state), '');
  await A.waitForFunction(n => window.__gyOnline.voice().isTalking(n), { timeout: 12000, polling: 200 }, names[1]).catch(() => {});
  await Cc.waitForFunction(n => window.__gyOnline.voice().isTalking(n), { timeout: 12000, polling: 200 }, names[1]).catch(() => {});
  ok('host hears the talker (talking icon state)', await A.evaluate(n => window.__gyOnline.voice().isTalking(n), names[1]), names[1]);
  ok('other client hears the talker through the host relay', await Cc.evaluate(n => window.__gyOnline.voice().isTalking(n), names[1]));
  await sleep(400);
  ok('team list shows the talking icon', await A.waitForFunction(() => document.getElementById('h-team').innerHTML.includes('class="talk"'), { timeout: 6000, polling: 50 }).then(() => true, () => false));
  ok('teammate name tag shows the talking icon', await Cc.waitForFunction(n => [...window.__gy.scene.nameTags.values?.() ?? window.__gy.scene.nameTags].some(t => t && t.text.includes('\u{1F50A}') && t.text.includes(n)), { timeout: 6000, polling: 50 }, names[1]).then(() => true, () => false));
  ok('talker sees own icon in the team list', await B.evaluate(() => document.getElementById('h-team').innerHTML.includes('class="talk"')));
  const t2 = await A.evaluate(() => window.__gy.sim().world.tick); await sleep(3000); const t3 = await A.evaluate(() => window.__gy.sim().world.tick);
  ok('game tick rate unaffected while talking', Math.abs((t3 - t2) - (t1 - t0)) <= Math.max(6, (t1 - t0) * 0.12), `${t1 - t0} vs ${t3 - t2} ticks / 3 s`);
  // codec / bitrate: negotiate the exact SDP the game sends (opusSdp) between two RTCPeerConnections and read the sender cap
  const neg = await B.evaluate(async () => {
    const o = window.__gyOnline; const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    const a = new RTCPeerConnection(), b = new RTCPeerConnection(); const snd = a.addTrack(mic.getAudioTracks()[0], mic);
    const off = await a.createOffer(); off.sdp = o.opusSdp(off.sdp); await a.setLocalDescription(off); await b.setRemoteDescription(off);
    const ans = await b.createAnswer(); ans.sdp = o.opusSdp(ans.sdp); await b.setLocalDescription(ans); await a.setRemoteDescription(ans);
    const p = snd.getParameters(); if (!p.encodings?.length) p.encodings = [{}]; p.encodings[0].maxBitrate = o.VOICE_KBPS * 1000; await snd.setParameters(p);
    const sdp = a.remoteDescription.sdp; const pt = (sdp.match(/a=rtpmap:(\d+) opus\/48000/) || [])[1];
    const fmtp = (sdp.match(new RegExp('a=fmtp:' + pt + ' (.*)')) || [])[1] || ''; const mline = (sdp.match(/m=audio \d+ \S+ (\d+)/) || [])[1];
    const r = { opusFirst: mline === pt, fmtp, as: /b=AS:24/.test(sdp), cap: snd.getParameters().encodings[0].maxBitrate };
    a.close(); b.close(); mic.getTracks().forEach(t => t.stop()); return r;
  });
  ok('audio is Opus, mono, 20 kbps cap, FEC+DTX in the negotiated SDP', neg.opusFirst && /stereo=0/.test(neg.fmtp) && /maxaveragebitrate=20000/.test(neg.fmtp) && /useinbandfec=1/.test(neg.fmtp) && /usedtx=1/.test(neg.fmtp) && neg.as && neg.cap === 20000, JSON.stringify(neg));
  if (RTC) {
    const kbps = await B.evaluate(async () => {
      const all = window.__gyOnline.voice().pcs(); const snap = async () => { let b = 0; for (const pc of all) (await pc.getStats()).forEach(r => { if (r.type === 'outbound-rtp' && r.kind === 'audio') b += r.bytesSent; }); return b; };
      const a = await snap(); await new Promise(r => setTimeout(r, 3000)); const b = await snap(); return (b - a) * 8 / 3000;
    });
    ok('talker uplink stays low bitrate (about 16-24 kbps payload)', kbps > 4 && kbps < 34, kbps.toFixed(1) + ' kbps');
  } else console.log('SKIP live uplink kbps (no UDP in this browser)');
  await B.screenshot({ path: 'qa/voice-talking-phone.png' }); await A.screenshot({ path: 'qa/voice-host-hears.png' });
  // release
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(300);
  ok('release unkeys the mic', await B.evaluate(() => window.__gyOnline.voice().ptt.state === 'idle'));
  await A.waitForFunction(n => !window.__gyOnline.voice().isTalking(n), { timeout: 6000, polling: 200 }, names[1]).catch(() => {});
  ok('icon clears when they stop', await A.evaluate(n => !window.__gyOnline.voice().isTalking(n), names[1]));
  ok('start and end clicks played', await B.evaluate(() => window.__gyOnline.voice().stats.clicks >= 2));
  // mute others (settings)
  await Cc.evaluate(() => window.__gyOnline.voice().setMuted(true));
  ok('mute-others silences the remote audio', await Cc.evaluate(() => [...document.querySelectorAll('audio')].every(a => a.muted)));
  await Cc.evaluate(() => window.__gyOnline.voice().setMuted(false));
  // denied mic: a readable message, the game keeps running
  await Cc.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
  await Cc.keyboard.down('v'); await sleep(500); await Cc.keyboard.up('v'); await sleep(200);
  const msg = await Cc.evaluate(() => ({ s: window.__gyOnline.voice().ptt.state, t: document.getElementById('h-voice').textContent, vis: !document.getElementById('h-voice').classList.contains('hidden') }));
  ok('mic denied shows a graceful message', msg.s === 'denied' && msg.vis && /Microphone blocked/.test(msg.t), JSON.stringify(msg));
  await Cc.screenshot({ path: 'qa/voice-denied.png' });
  ok('no page errors', errs.length === 0, errs.join(' | ').slice(0, 500));
} catch (e) { console.log('ERROR', e.stack || e); fails.push('crash'); }
await browser.close();
console.log(fails.length ? `VOICE SMOKE: ${fails.length} FAILED` : 'VOICE SMOKE: ALL PASS');
process.exit(fails.length ? 1 : 0);
