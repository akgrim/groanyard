// M + L: global chat and players-online badge over the hub (?net=local: Web Lock election + BroadcastChannel).
// node tools/chat-smoke.mjs   (needs a build in dist/)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4183, URL0 = `http://127.0.0.1:${PORT}/?net=local`;
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const br = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, protocolTimeout: 60000, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const errs = [], checks = [];
const ok = (name, v, info = '') => { const l = `${v ? 'PASS' : 'FAIL'} ${name} ${info}`; checks.push(l); console.log(l); };
let opener = null;
async function page(name, w, h, touch) {
  let pg;
  if (!opener) { pg = (await br.pages())[0] || await br.newPage(); opener = pg; }
  else { const tgt = br.waitForTarget(t => t.opener() === opener.target() && t.type() === 'page'); await opener.evaluate((w, h) => { window.open('about:blank', '_blank', `popup,width=${w},height=${h}`); }, w, h); pg = await (await tgt).page(); }
  pg.on('pageerror', e => errs.push(name + ': ' + e));
  await pg.setViewport({ width: w, height: h, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
  await pg.goto(URL0, { waitUntil: 'load' }); await pg.waitForFunction('window.__gyReady === true', { timeout: 20000, polling: 300 });
  return pg;
}
const role = pg => pg.evaluate(() => window.__gyChat?.hub()?.role || 'none');
try {
  const A = await page('A', 1280, 720, false);
  await A.waitForFunction(() => window.__gyChat?.hub()?.role === 'hub', { timeout: 10000 }).catch(() => {});
  ok('first tab is the hub', (await role(A)) === 'hub');
  const B = await page('B', 390, 844, true);
  await B.waitForFunction(() => window.__gyChat?.hub()?.role === 'member', { timeout: 10000 }).catch(() => {});
  ok('second tab joins as member', (await role(B)) === 'member');
  await sleep(800);
  const cnt = pg => pg.evaluate(() => ({ n: document.getElementById('online-n').textContent, shown: !document.getElementById('online-now').classList.contains('hidden') }));
  const ca = await cnt(A), cb = await cnt(B);
  ok('L: both show 2 online on the title', ca.n === '2' && cb.n === '2' && ca.shown && cb.shown, JSON.stringify([ca, cb]));
  await A.evaluate(() => document.getElementById('m-chat').click());
  await B.evaluate(() => document.getElementById('m-chat').click());
  ok('M: chat panel in the TV menu', await B.evaluate(() => !document.getElementById('tv-chat').classList.contains('hidden')));
  ok('M: real text input', await B.evaluate(() => { const i = document.getElementById('chat-input'); return i.tagName === 'INPUT' && i.type === 'text' && i.maxLength === 140; }));
  await B.tap('#chat-input'); await B.keyboard.type('hello from the phone, what the fuck');
  const wbefore = await B.evaluate(() => window.__gy.scene.menuS.arms.join());
  await B.keyboard.press('Enter'); await sleep(600);
  const logA = await A.$$eval('#chat-log li', ls => ls.map(l => l.textContent));
  ok('M: message reaches the other tab, filtered', logA.some(t => /hello from the phone, what the f\*\*\*/.test(t)), JSON.stringify(logA));
  ok('M: typing does not wiggle the straps', (await B.evaluate(() => window.__gy.scene.menuS.arms.join())) === wbefore);
  for (let i = 0; i < 4; i++) { await B.type('#chat-input', 'spam ' + i); await B.keyboard.press('Enter'); }
  await sleep(400);
  ok('M: rate limit kicks in', /slow down/i.test(await B.$eval('#chat-status', e => e.textContent)), await B.$eval('#chat-status', e => e.textContent));
  await A.type('#chat-input', 'hi phone'); await A.keyboard.press('Enter'); await sleep(500);
  ok('M: hub tab can chat too', (await B.$$eval('#chat-log li', ls => ls.map(l => l.textContent))).some(t => t.includes('hi phone')));
  const dockVis = pg => pg.evaluate(() => !document.getElementById('chat-dock').classList.contains('hidden'));
  ok('M2: chat docked under the room on the tall phone', await dockVis(B)); ok('M2: no dock in landscape', !(await dockVis(A)));
  ok('M2: dock shows the log', (await B.$$eval('#chat-dock .chat-log li', ls => ls.map(l => l.textContent))).some(t => t.includes('hi phone')));
  await B.reload({ waitUntil: 'load' }); await B.waitForFunction('window.__gyReady === true', { timeout: 20000 }); await sleep(1500);
  ok('M3: log survives a reload', (await B.$$eval('#chat-dock .chat-log li', ls => ls.map(l => l.textContent))).some(t => t.includes('hi phone')));
  await B.screenshot({ path: 'qa/m-chat-phone.png' }); await A.screenshot({ path: 'qa/m-chat-desktop.png' });
  await A.close(); await sleep(2500);
  ok('hub moves to the next tab when the hub closes', (await role(B)) === 'hub', await role(B));
  ok('L: count drops to 1', (await cnt(B)).n === '1', JSON.stringify(await cnt(B)));
  opener = B; const C = await page('C', 1000, 700, false); await sleep(1500);
  ok('a new tab joins the new hub', (await role(C)) === 'member' && (await cnt(C)).n === '2', JSON.stringify(await cnt(C)));
} catch (e) { console.log('ERROR', e); errs.push(String(e)); }
ok('no page errors', !errs.length, errs.join(' | '));
await br.close();
const fails = checks.filter(c => c.startsWith('FAIL')).length;
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
