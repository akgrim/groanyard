// Drop-in online play over the in-browser test transport (?net=local, two popup windows in one browser):
// A plays solo (auto-online claims a Quick Play id) -> B presses Quick match and joins mid-game ->
// teammate arrows -> A does online Save and Quit -> A re-hosts from Continue -> B takes over the saved player.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4190, URL0 = `http://127.0.0.1:${PORT}/?net=local`;
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 90000, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const fails = [], errs = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const A = (await br.pages())[0] || await br.newPage();
const tgt = br.waitForTarget(t => t.opener() === A.target() && t.type() === 'page');
await A.goto('about:blank'); await A.evaluate(() => window.open('about:blank', '_blank', 'popup,width=844,height=390'));
const B = await (await tgt).page();
for (const [n, p, w, h] of [['A', A, 844, 390], ['B', B, 844, 390]]) {
  p.on('pageerror', e => errs.push(n + ': ' + e)); p.on('console', m => { if (m.text().startsWith('[net]')) console.log(n, m.text()); });
  await p.setViewport({ width: w, height: h, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await p.goto(URL0, { waitUntil: 'load' }); await p.waitForFunction('window.__gyReady === true', { timeout: 30000 });
  await p.evaluate(n => { localStorage.setItem('groanyard_web_save', JSON.stringify({ ...JSON.parse(localStorage.getItem('groanyard_web_save') || '{}') })); window.__gySave.clearSave('host'); window.__gySave.clearSave('solo'); }, n);
}
const S = p => p.evaluate(() => { const s = window.__gy.scene; if (!s || !s.sim) return null; const w = s.sim.world; return { role: s.net ? s.net.role : 'solo', me: s.me, n: w.players.length, round: w.round, names: w.players.map(p => p.name), crews: w.players.map(p => p.crew), gone: w.players.map(p => !!p.gone), pts: w.players.map(p => p.points), weap: w.players.map(p => p.weapons.map(x => x.id).join('+')), arrows: (s.mateArrows || []).length }; });
// A: solo game, jump to round 7 so the drop-in gets the Commando
await A.evaluate(() => window.__gyStart('house', 3)); await sleep(3000);
await A.evaluate(() => { const s = window.__gy.scene; s.sim.world.players[0].inv = 1e9; s.sim.startRound(7); });
await A.waitForFunction(() => window.__gyOnline.state().cur === 'host', { timeout: 15000 });
ok(true, 'A: solo game claimed a Quick Play id: ' + await A.evaluate(() => window.__gySave.roomCode()));
// B: Quick match
await B.evaluate(() => { document.getElementById('m-online').click(); document.getElementById('on-quick').click(); });
await B.waitForFunction(() => window.__gy.scene && window.__gy.scene.sim && window.__gy.scene.net && !window.__gy.scene.menu, { timeout: 30000 });
await sleep(2500);
const a1 = await S(A), b1 = await S(B);
ok(a1.role === 'host' && a1.n === 2, 'A turned into the host with 2 players: ' + JSON.stringify(a1));
ok(b1.role === 'client' && b1.me === 1 && b1.n === 2, 'B joined mid-game as player 2: ' + JSON.stringify(b1));
ok(a1.weap[1] === 'm1911+commando', 'round-7 drop-in starts with the Commando (' + a1.weap[1] + ')');
ok(a1.crews[0] !== a1.crews[1], 'different characters: ' + a1.crews);
// teammate arrow: push B far away from A on the host
await A.evaluate(() => { const w = window.__gy.scene.sim.world, a = w.players[0], b = w.players[1]; b.x = a.x + 1400; b.y = a.y; });
await sleep(400);
const arrowA = await A.evaluate(() => window.__gy.scene.mateArrows.map(m => ({ crew: m.crew, name: m.name })));
const arrowB = await B.evaluate(() => window.__gy.scene.mateArrows.map(m => ({ crew: m.crew, name: m.name })));
ok(arrowA.length === 1 && arrowA[0].crew === a1.crews[1], 'A sees a colour-coded arrow to B: ' + JSON.stringify(arrowA));
ok(arrowB.length === 1 && arrowB[0].crew === a1.crews[0], 'B sees a colour-coded arrow to A: ' + JSON.stringify(arrowB));
await A.screenshot({ path: 'qa/teammate-arrow-host.png' }); await B.screenshot({ path: 'qa/teammate-arrow-client.png' });
// A: online Save and Quit
await A.evaluate(() => { const w = window.__gy.scene.sim.world; w.players[1].points = 4321; });
await sleep(300);
await A.evaluate(() => { window.__gy.scene.setPaused(true); document.getElementById('p-savequit').click(); });
await sleep(1500);
const bEnded = await B.evaluate(() => document.getElementById('on-status').textContent);
ok(/saved the game/.test(bEnded), 'B is told the host saved: ' + JSON.stringify(bEnded));
const hs = await A.evaluate(() => { const s = window.__gySave.getSave('host'); return s && { round: s.round, roster: s.roster, n: s.world.players.length }; });
ok(hs && hs.n === 2 && hs.roster.length === 2, 'host save holds both players: ' + JSON.stringify(hs));
await A.screenshot({ path: 'qa/online-save-title.png' });
// A re-hosts
await A.evaluate(() => document.getElementById('m-continue-host').click());
await A.waitForFunction(() => window.__gyOnline.state().cur === 'host' && window.__gy.scene && !window.__gy.scene.menu, { timeout: 20000 });
await sleep(1000);
const a2 = await S(A);
ok(a2.n === 2 && a2.gone[1] && a2.round === hs.round, 'A continues alone; the absent player is parked: ' + JSON.stringify(a2));
// B Quick match again -> offer -> take over
await B.evaluate(() => { document.getElementById('m-online').click(); document.getElementById('on-quick').click(); });
await B.waitForFunction(() => document.querySelector('#on-status .offer-take'), { timeout: 30000 });
await B.screenshot({ path: 'qa/online-takeover-offer.png' });
const offer = await B.evaluate(() => document.querySelector('#on-status .offer').innerText);
ok(/Take over/i.test(offer) && /4,321 pts/.test(offer) && /Join fresh/i.test(offer), 'B is offered the saved player or a fresh start: ' + JSON.stringify(offer));
await B.evaluate(() => document.querySelector('#on-status .offer-take').click());
await B.waitForFunction(() => window.__gy.scene && window.__gy.scene.net && !window.__gy.scene.menu, { timeout: 20000 });
await sleep(2000);
const a3 = await S(A), b3 = await S(B);
ok(!a3.gone[1] && a3.pts[1] >= 4321 && a3.weap[1].includes('commando'), 'B took over with the saved points and guns: ' + JSON.stringify(a3));
ok(b3.me === 1, 'B controls player 2 again');
ok(!errs.length, 'no page errors ' + errs.join(' | '));
await br.close(); console.log(fails.length ? 'DROPIN: FAIL' : 'DROPIN: ALL PASS'); process.exit(fails.length ? 1 : 0);
