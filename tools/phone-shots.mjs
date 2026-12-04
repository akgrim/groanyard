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
const run = async (name, w, h, fn, qs = '', waitReady = true) => {
  if (want.length && !want.includes(name)) return;
  const page = await (await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(URL0 + qs); if (waitReady) await page.waitForFunction('window.__gyReady === true'); await sleep(800);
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
const artOf = page => page.evaluate(() => getComputedStyle(document.querySelector('#splash .sp-art')).backgroundImage);
const splashChecks = async (page, tag) => {
  const t = await page.evaluate(() => document.getElementById('splash')?.innerText || '');
  for (const s of ['GROANYARD', 'Vibe coded by GRIMLife Studios and partners', '\u00a9 2026 GRIMLife Studios. All rights reserved.', 'unofficial fan-made parody', 'Contains cartoon violence and zombies.', 'Privacy: no ads, no tracking', 'Tap to start'])
    ok(t.toLowerCase().includes(s.toLowerCase()), tag + ': shows "' + s + '"');
  ok(/v0\.\d+\.\d+\+[0-9a-f]{7}/.test(t), tag + ': version with commit hash (' + (t.match(/v0\.[^\s]+/) || [''])[0] + ')');
  const fine = await page.evaluate(() => { const r = document.querySelector('#splash .sp-credit').getBoundingClientRect(); return { top: r.top, h: innerHeight, fs: parseFloat(getComputedStyle(document.querySelector('#splash .sp-fine')).fontSize) }; });
  ok(fine.top > fine.h * 0.55 && fine.fs >= 8, tag + ': small print sits in the bottom band, ' + fine.fs + ' px');
  const ov = await page.evaluate(() => { const a = document.querySelector('#splash .sp-tap').getBoundingClientRect(), b = document.querySelector('#splash .sp-credit').getBoundingClientRect(); return a.bottom <= b.top; });
  ok(ov, tag + ': Tap to start does not overlap the credits');
  const z = await page.evaluate(() => getComputedStyle(document.querySelector('#splash .sp-art')).animationName);
  ok(z === 'sp-zoom', tag + ': slow zoom running');
};
await run('splash-portrait', 390, 844, async page => {
  ok(/vertical/.test(await artOf(page)), 'portrait: 9:16 art');
  await splashChecks(page, 'portrait');
  await sleep(1200); await page.screenshot({ path: 'qa/splash-portrait.png' });
  await page.setViewportSize({ width: 844, height: 390 }); await sleep(300);
  ok(!/vertical/.test(await artOf(page)) && /gunslinger\.jpg/.test(await artOf(page)), 'rotate to landscape switches to 16:9 art live');
  await page.setViewportSize({ width: 390, height: 844 }); await sleep(300);
  ok(/vertical/.test(await artOf(page)), 'rotate back switches to 9:16 art');
  await page.waitForFunction('window.__gyReady === true');
  await page.touchscreen.tap(195, 400); await sleep(700);
  ok(!(await page.evaluate(() => !!document.getElementById('splash'))), 'tap dismisses splash');
  ok(await page.evaluate(() => !document.getElementById('scr-title').classList.contains('hidden')), 'title room shows after the tap');
  await page.evaluate(() => { document.getElementById('m-settings').click(); document.getElementById('t-legal').click(); }); await sleep(400);
  const lt = await page.evaluate(() => document.getElementById('tv-legal').innerText);
  ok(/GRIMLife Studios/.test(lt) && /Privacy: no ads/.test(lt) && /Treyarch/.test(lt) && /cartoon violence/.test(lt), 'Settings > Legal / About has the full notices');
  await page.screenshot({ path: 'qa/legal-about.png' });
}, '?splash', false);
await run('splash-landscape', 844, 390, async page => {
  ok(!/vertical/.test(await artOf(page)), 'landscape: 16:9 art');
  await splashChecks(page, 'landscape');
  await sleep(1200); await page.screenshot({ path: 'qa/splash-landscape.png' });
}, '?splash', false);
await browser.close(); console.log(fails.length ? 'PHONE SHOTS: FAIL' : 'PHONE SHOTS: ALL PASS'); process.exit(fails.length ? 1 : 0);
