// Phone QA shots for the Dec 3 evening batch. Run after `npx vite build`:  node tools/phone-shots.mjs [which...]
//   landscape-buttons -> qa/landscape-buttons.png (flat bottom row), portrait -> qa/portrait-buttons.png
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4243, URL0 = `http://127.0.0.1:${PORT}/`, want = process.argv.slice(2);
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const run = async (name, w, h, fn) => {
  if (want.length && !want.includes(name)) return;
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(URL0); await page.waitForFunction('window.__gyReady === true'); await sleep(800);
  await fn(page);
  ok(!errs.length, name + ': no page errors ' + errs.join('|'));
  await page.close();
};
const startGame = async page => { await page.evaluate(() => window.__gyStart('house', 7)); await sleep(2500); };
const btnBoxes = page => page.evaluate(() => [...document.querySelectorAll('#touch-actions .tbtn')].filter(b => b.offsetParent).map(b => { const r = b.getBoundingClientRect(); return { id: b.id, x: r.x, y: r.y, w: r.width, h: r.height }; }));
await run('landscape-buttons', 844, 390, async page => {
  await startGame(page);
  const b = await btnBoxes(page);
  const bottoms = b.map(q => q.y + q.h), spread = Math.max(...bottoms) - Math.min(...bottoms);
  ok(b.length >= 7, 'landscape: ' + b.length + ' buttons visible');
  ok(spread <= 8, 'landscape: buttons sit in one flat row (bottom edges within ' + spread.toFixed(1) + ' px)');
  const xs = b.map(q => q.x).sort((a, c) => a - c); let overlap = false; for (const q of b) for (const o of b) if (q !== o && q.x < o.x + o.w - 1 && o.x < q.x + q.w - 1) overlap = true;
  ok(!overlap, 'landscape: no buttons overlap');
  ok(Math.max(...bottoms) <= 390 && Math.min(...b.map(q => q.y)) > 390 * 0.6, 'landscape: row is along the bottom of the screen');
  await page.screenshot({ path: 'qa/landscape-buttons.png' });
});
await run('portrait', 390, 844, async page => {
  await startGame(page);
  const b = await btnBoxes(page), bottoms = b.map(q => q.y + q.h);
  ok(Math.max(...bottoms) - Math.min(...bottoms) > 20, 'portrait keeps the triangle layout');
  await page.screenshot({ path: 'qa/portrait-buttons.png' });
});
await browser.close(); console.log(fails.length ? 'PHONE SHOTS: FAIL' : 'PHONE SHOTS: ALL PASS'); process.exit(fails.length ? 1 : 0);
