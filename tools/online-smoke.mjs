// Two browsers, real PeerJS broker: host a room, join by code, start, move the client, check the host sees it.
// node tools/online-smoke.mjs   (needs a build in dist/)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
// Modes: `local` (default) runs two tabs over a BroadcastChannel stand-in for the full game path;
// `broker` checks the real free PeerJS broker (room creation, wrong code). This box blocks UDP, so
// real WebRTC data can't flow here; that path is covered by the loopback unit tests.
const MODE = process.argv[2] || 'local';
const PORT = 4182, URL0 = (process.env.GY_URL || `http://127.0.0.1:${PORT}/`) + (MODE === 'local' ? '?net=local' : '');
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const launch = () => puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
const errs = [], checks = [];
const ok = (name, v, info = '') => { const l = `${v ? 'PASS' : 'FAIL'} ${name} ${info}`; checks.push(l); console.log(l); };
const clk = (pg, id) => pg.evaluate(i => document.getElementById(i).click(), id);
const browsers = [];
let shared = null, opener = null;
async function page(name, w, h, touch) {
  if (!shared) { shared = await launch(); browsers.push(shared); }
  let pg;
  if (!opener) { pg = (await shared.pages())[0] || await shared.newPage(); opener = pg; }
  else {
    // a popup is its own window, so both games keep animating (background tabs stop requestAnimationFrame)
    const tgt = shared.waitForTarget(t => t.opener() === opener.target() && t.type() === 'page');
    await opener.evaluate((w, h) => { window.open('about:blank', '_blank', `popup,width=${w},height=${h}`); }, w, h);
    pg = await (await tgt).page();
  } pg.on('pageerror', e => errs.push(name + ': ' + e)); console.log('open', name);
  pg.on('console', m => { if (m.type() === 'error') errs.push(name + ' console: ' + m.text()); if (m.text().startsWith('[net]')) console.log(name, m.text()); });
  await pg.setViewport({ width: w, height: h, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
  await pg.goto(URL0, { waitUntil: 'load' }); await pg.waitForFunction('window.__gyReady === true', { timeout: 20000, polling: 300 });
  return pg;
}
try {
  if (MODE === 'broker') {
    const A = await page('host', 1000, 700, false);
    await clk(A, 'm-online'); await clk(A, 'on-host');
    await A.waitForFunction(() => document.getElementById('on-roomcode').textContent.length >= 5, { timeout: 20000, polling: 300 }).catch(() => {});
    const code = await A.$eval('#on-roomcode', e => e.textContent);
    ok('broker: room registered', /^[A-Z2-9]{5}$/.test(code), code);
    await A.screenshot({ path: 'qa/c-online-lobby-broker.png' });
    const C = await page('bad', 800, 600, false);
    await clk(C, 'm-online'); await C.evaluate(() => { document.getElementById('on-code').value = 'ZZZZ9'; }); await clk(C, 'on-join');
    await C.waitForFunction(() => document.getElementById('on-status').classList.contains('err'), { timeout: 25000, polling: 300 }).catch(() => {});
    ok('broker: clear message for a wrong code', /No room/i.test(await C.$eval('#on-status', e => e.textContent)), await C.$eval('#on-status', e => e.textContent));
    throw new Error('__done');
  }
  const A = await page('host', 1280, 720, false);
  const B = await page('client', 1280, 720, false);
  await clk(A, 'm-online'); await clk(A, 'on-host');
  await A.waitForFunction(() => document.getElementById('on-roomcode').textContent.length >= 5, { timeout: 20000, polling: 300 });
  const code = await A.$eval('#on-roomcode', e => e.textContent);
  ok('host room code shown', /^[A-Z2-9]{5}$/.test(code), code);
  await clk(B, 'm-online'); await B.evaluate(v => { document.getElementById('on-code').value = v; }, code.toLowerCase()); await clk(B, 'on-join');
  await A.waitForFunction(() => document.querySelectorAll('#on-players li').length === 2, { timeout: 25000, polling: 300 }).catch(() => {});
  const plist = await A.$$eval('#on-players li', ls => ls.map(l => l.textContent));
  console.log('client status:', await B.$eval('#on-status', e => e.textContent));
  ok('host sees 2 players', plist.length === 2, JSON.stringify(plist));
  const bcode = await B.$eval('#on-roomcode', e => e.textContent).catch(() => '');
  ok('client sees room code', bcode === code, bcode);
  await A.screenshot({ path: 'qa/c-online-lobby-host.png' }); await B.screenshot({ path: 'qa/c-online-lobby-client.png' });
  // O: both stand in the title room, out of the straps, and see each other walk
  await sleep(1500);
  const lob = pg => pg.evaluate(() => { const sc = window.__gy.scene; const p = sc.sim.world.players[0]; return { mode: sc.menuS.mode, seat: sc.lobbySeat, av: sc.lobbyAv.size, x: p.x, y: p.y, others: [...sc.lobbyAv.values()].map(v => [Math.round(v.x), Math.round(v.y)]) }; });
  const la = await lob(A), lb = await lob(B);
  ok('O: host free by the table, sees joiner', la.mode === 'free' && la.seat === 0 && la.av === 1, JSON.stringify(la));
  ok('O: joiner in the room, sees host', lb.mode === 'free' && lb.seat === 1 && lb.av === 1, JSON.stringify(lb));
  await B.keyboard.down('a'); await sleep(900); await B.keyboard.up('a'); await sleep(700);
  const la2 = await lob(A), lb2 = await lob(B);
  ok('O: host sees the joiner walk', Math.abs(la2.others[0][0] - lb2.x) < 12 && Math.abs(la2.others[0][0] - la.others[0][0]) > 20, JSON.stringify([la.others, la2.others, lb2.x]));
  await A.screenshot({ path: 'qa/o-lobby-room-host.png' });
  await clk(A, 'on-start');
  await B.waitForFunction(() => window.__gy && window.__gy.scene.net, { timeout: 20000, polling: 300 });
  await sleep(3000);
  const st = await B.evaluate(() => ({ me: window.__gy.me(), n: window.__gy.sim().world.players.length, tick: window.__gy.sim().world.tick }));
  ok('client in game as player 2', st.me === 1 && st.n === 2, JSON.stringify(st));
  const before = await A.evaluate(() => { const p = window.__gy.sim().world.players[1]; p.inv = 999; window.__gy.sim().world.players[0].inv = 999; return [p.x, p.y]; });
  await B.keyboard.down('d'); await sleep(1500); await B.keyboard.up('d');
  await sleep(600);
  const after = await A.evaluate(() => { const p = window.__gy.sim().world.players[1]; return [p.x, p.y]; });
  const bpos = await B.evaluate(() => { const p = window.__gy.sim().world.players[1]; return [p.x, p.y]; });
  const moved = Math.hypot(after[0] - before[0], after[1] - before[1]);
  ok('client input moves player on host', moved > 40, `moved ${moved.toFixed(0)}px`);
  ok('client prediction agrees with host', Math.hypot(bpos[0] - after[0], bpos[1] - after[1]) < 20, `diff ${Math.hypot(bpos[0] - after[0], bpos[1] - after[1]).toFixed(1)}px`);
  // correction metric: while walking, how big are the corrections the client had to apply, and did any snap?
  await B.evaluate(() => { const sc = window.__gy.scene; sc.perf.corrErr.length = 0; sc.perf.snaps = 0; });
  await B.keyboard.down('a'); await sleep(900); await B.keyboard.up('a'); await B.keyboard.down('s'); await sleep(900); await B.keyboard.up('s'); await sleep(400);
  const pm = await B.evaluate(() => window.__gy.perf());
  ok('client corrections are small and nothing snaps', pm.snaps === 0 && pm.corrMax < 40, `corrections ${pm.corrN}, p95 ${pm.corrP95.toFixed(2)}px, max ${pm.corrMax.toFixed(2)}px, snaps ${pm.snaps}, frame p95 ${pm.p95.toFixed(0)}ms`);
  await sleep(5000);
  const sync = await Promise.all([A, B].map(p => p.evaluate(() => { const w = window.__gy.sim().world; return { round: w.round, z: w.zombies.length, tick: w.tick }; })));
  ok('round and horde agree', sync[0].round === sync[1].round && Math.abs(sync[0].z - sync[1].z) <= 2, JSON.stringify(sync));
  const bw = await B.evaluate(() => window.__gy.scene.net.client.bandwidthIn());
  ok('client download under 15 KB/s', bw < 15000, `${(bw / 1024).toFixed(1)} KB/s`);
  const room = await B.$eval('#h-team', e => e.textContent);
  ok('room code in HUD', room.includes(code), room.slice(0, 40));
  await A.screenshot({ path: 'qa/c-online-host.png' }); await B.screenshot({ path: 'qa/c-online-client.png' });
  // host quits: client must get a clear message
  await A.evaluate(() => window.__gy.scene.setPaused(true)); await sleep(300);
  await clk(A, 'p-quit');
  await B.waitForFunction(() => !document.getElementById('scr-title').classList.contains('hidden'), { timeout: 15000, polling: 300 }).catch(() => {});
  const msg = await B.$eval('#on-status', e => e.textContent).catch(() => '');
  ok('client told when host leaves', /host/i.test(msg), msg);
  // quick match: nobody waiting -> A hosts a public room; then B finds and joins it
  await A.evaluate(() => { document.querySelector('#tv-online .tvback').click(); document.getElementById('m-online').click(); document.getElementById('on-quick').click(); });
  await A.waitForFunction(() => document.getElementById('on-roomcode').textContent.startsWith('QUICK') && !document.getElementById('on-lobby').classList.contains('hidden'), { timeout: 40000, polling: 300 }).catch(() => {});
  const qa = await A.evaluate(() => [document.getElementById('on-roomcode').textContent, window.__gyOnline.state().cur]);
  ok('quick match hosts when no game is open', qa[1] === 'host' && /^QUICK\d$/.test(qa[0]), JSON.stringify(qa));
  await B.evaluate(() => { document.getElementById('on-status').classList.remove('err'); document.getElementById('on-quick').click(); });
  await B.waitForFunction(() => window.__gyOnline.state().cur === 'client', { timeout: 20000, polling: 300 }).catch(() => {});
  await sleep(800);
  const qb = await B.evaluate(() => [document.getElementById('on-roomcode').textContent, window.__gyOnline.state().cur]);
  ok('quick match joins an open game', qb[1] === 'client' && qb[0] === qa[0], JSON.stringify(qb));
  // bad code
  const C = await page('bad', 800, 600, false);
  await clk(C, 'm-online'); await C.evaluate(v => { document.getElementById('on-code').value = v; }, 'ZZZZ9'); await clk(C, 'on-join');
  await C.waitForFunction(() => document.getElementById('on-status').classList.contains('err'), { timeout: 20000, polling: 300 }).catch(() => {});
  const bad = await C.$eval('#on-status', e => e.textContent);
  ok('clear message for a wrong code', /No room|couldn/i.test(bad), bad);
} catch (e) { if (e.message !== '__done') errs.push('script: ' + e.message); }
console.log(checks.join('\n'));
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no page errors');
for (const b of browsers) await b.close(); process.exit(checks.some(c => c.startsWith('FAIL')) || errs.length ? 1 : 0);
