// Real multi-touch test (Playwright + Chrome DevTools Input.dispatchTouchEvent).
// node tools/touch-e2e.mjs [cycles]   (needs a build in dist/)
// Drives 2-3 simultaneous fingers (move stick + aim stick + a button) for many cycles,
// ending with touchEnd or touchCancel, and checks the stick vectors, the button, and that nothing sticks.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const CYCLES = +(process.argv[2] || 60);
const PORT = 4186, URL0 = `http://127.0.0.1:${PORT}/`;
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto(URL0); await page.waitForFunction('window.__gyReady === true');
await page.evaluate(() => window.__gyStart('keno', 5)); await page.waitForFunction('window.__gy && window.__gy.scene.input2', null, { polling: 200 });
await sleep(1500);
await page.evaluate(() => { const w = window.__gy.sim().world; w.players[0].inv = 1e9; window.__gy.scene.input2.autoShoot = false; });
const cdp = await ctx.newCDPSession(page);
const touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(p => ({ x: p.x, y: p.y, id: p.id, radiusX: 8, radiusY: 8, force: 1 })) });
const state = () => page.evaluate(() => {
  const i = window.__gy.scene.input2, m = i.touch.vec('move'), a = i.touch.vec('aim');
  return { m, a, move: !!i.touch.move, aim: !!i.touch.aim, down: [...document.querySelectorAll('.tbtn.down')].map(b => b.id).filter(id => id !== 't-auto'), reloadLatch: i.latch.reload, stats: i.stats };
});
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const fails = []; let checks = 0, cancels = 0, three = 0;
const near = (a, b, tol = 0.06) => Math.abs(a - b) < tol;
const reloadBtn = await page.evaluate(() => { const r = document.getElementById('t-reload').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
let nextId = 1;
for (let c = 0; c < CYCLES; c++) {
  const L = { id: nextId++, x: 30 + rnd() * 140, y: 260 + rnd() * 300 };
  const R = { id: nextId++, x: 220 + rnd() * 140, y: 260 + rnd() * 300 };
  const withBtn = c % 3 === 0; const B = { id: nextId++, ...reloadBtn };
  const pts = [L, R];
  // fingers land in different orders
  if (c % 2) { await touch('touchStart', [L]); await touch('touchStart', [L, R]); } else { await touch('touchStart', [R]); await touch('touchStart', [L, R]); }
  if (withBtn) { pts.push(B); await touch('touchStart', pts); three++; }
  const am = rnd() * Math.PI * 2, aa = rnd() * Math.PI * 2;
  for (let s = 1; s <= 4; s++) {
    const k = s / 4 * 80;
    const pL = { ...L, x: L.x + Math.cos(am) * k, y: L.y + Math.sin(am) * k }, pR = { ...R, x: R.x + Math.cos(aa) * k, y: R.y + Math.sin(aa) * k };
    await touch('touchMove', withBtn ? [pL, pR, B] : [pL, pR]);
  }
  await sleep(40);
  const st = await state(); checks++;
  const mAng = Math.atan2(st.m.y, st.m.x), aAng = Math.atan2(st.a.y, st.a.x);
  const dAng = (x, y) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
  if (!st.move || !st.aim) fails.push(`cycle ${c}: stick missing ${JSON.stringify(st)}`);
  else {
    if (!near(Math.hypot(st.m.x, st.m.y), 1) || dAng(mAng, am) > 0.05) fails.push(`cycle ${c}: move vector ${JSON.stringify(st.m)} want angle ${am.toFixed(2)}`);
    if (!near(Math.hypot(st.a.x, st.a.y), 1) || dAng(aAng, aa) > 0.05) fails.push(`cycle ${c}: aim vector ${JSON.stringify(st.a)} want angle ${aa.toFixed(2)}`);
  }
  if (withBtn && !st.down.includes('t-reload')) fails.push(`cycle ${c}: reload button not held while sticks active`);
  // end: cancel, or lift fingers one at a time
  if (c % 4 === 3) { await touch('touchCancel', []); cancels++; }
  else {
    const order = c % 2 ? [L, R, B] : [R, L, B];
    let left = withBtn ? [L, R, B] : [L, R];
    for (const p of order) { if (!left.includes(p)) continue; left = left.filter(q => q !== p); await touch('touchEnd', left); }
  }
  await sleep(30);
  const after = await state();
  if (after.move || after.aim || after.down.length) fails.push(`cycle ${c}: stuck after release ${JSON.stringify(after)}`);
}
// player really walks: hold the move stick right for 1 s
const x0 = await page.evaluate(() => window.__gy.sim().world.players[0].x);
await touch('touchStart', [{ id: 900, x: 100, y: 400 }]); await touch('touchMove', [{ id: 900, x: 180, y: 400 }]);
await sleep(1000); const x1 = await page.evaluate(() => window.__gy.sim().world.players[0].x);
await touch('touchEnd', []);
if (!(x1 - x0 > 60)) fails.push(`player did not walk right with the stick: ${x0.toFixed(0)} -> ${x1.toFixed(0)}`);
// knife: tap, then quick swipe on the right half
const k0 = (await state()).stats.knives;
await touch('touchStart', [{ id: 901, x: 300, y: 450 }]); await touch('touchEnd', []);
await sleep(60);
await touch('touchStart', [{ id: 902, x: 300, y: 450 }]); await touch('touchMove', [{ id: 902, x: 300, y: 500 }]); await touch('touchEnd', []);
await sleep(120);
const k1 = (await state()).stats.knives;
if (k1 !== k0 + 1) fails.push(`tap-swipe knife did not fire (${k0} -> ${k1})`);
// moving stick while a blur happens: must reset
await touch('touchStart', [{ id: 903, x: 100, y: 400 }]); await touch('touchMove', [{ id: 903, x: 160, y: 400 }]);
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
const b = await state(); if (b.move) fails.push('stick survived window blur');
await touch('touchEnd', []);
await page.screenshot({ path: 'qa/e-touch-after.png' });
const st = await state();
console.log(`cycles ${CYCLES} (3-finger ${three}, touchcancel ${cancels}), vector checks ${checks}, stats ${JSON.stringify(st.stats)}`);
console.log(fails.length ? 'FAIL\n' + fails.slice(0, 20).join('\n') : 'PASS all multi-touch checks');
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no page errors');
await browser.close(); process.exit(fails.length || errs.length ? 1 : 0);
