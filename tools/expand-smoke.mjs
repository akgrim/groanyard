// U browser check: click the west '+' handle and the Expand menu's SE button, then TEST the grown map.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome', PORT = 4184, URL0 = `http://127.0.0.1:${PORT}/`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0; const check = (n, ok, d = '') => { console.log((ok ? 'PASS  ' : 'FAIL  ') + n + (d ? '  (' + d + ')' : '')); if (!ok) fails++; };
try {
  const page = await browser.newPage(), errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.setViewport({ width: 1280, height: 800 }); await page.goto(URL0 + '?editor', { waitUntil: 'load' });
  await page.waitForFunction('window.__ed && !document.getElementById("editor").classList.contains("hidden")', { timeout: 20000 });
  await page.evaluate(() => { const ed = window.__ed; ed.attach(new ed.model.constructor()); const m = ed.model; m.placeObject('pspawn', 3, 3); m.placeObject('perk', 5, 3); m.addFloor('Up', false); m.changed(true); });
  const a = await page.evaluate(() => ({ cols: window.__ed.model.floor().cols, rows: window.__ed.model.floor().rows }));
  await page.click('.ed-plus[data-dir="w"]'); await sleep(200);
  let s = await page.evaluate(() => { const m = window.__ed.model, f = m.floor(); return { cols: f.cols, rows: f.rows, up: m.map.floors[1].cols, perk: f.objects.find(o => o.t === 'perk') }; });
  check('the west + handle adds a chunk on every floor', s.cols === a.cols * 2 && s.rows === a.rows && s.up === s.cols, JSON.stringify(s));
  check('things shift east with the new chunk', s.perk.x === 5 + a.cols && s.perk.y === 3, JSON.stringify(s.perk));
  await page.click('#ed-expand'); await page.click('#ed-expand-menu button[data-dir="se"]'); await sleep(200);
  s = await page.evaluate(() => { const f = window.__ed.model.floor(); return { cols: f.cols, rows: f.rows, perk: f.objects.find(o => o.t === 'perk') }; });
  check('Expand menu SE grows east and south', s.cols === a.cols * 3 && s.rows === a.rows * 2 && s.perk.x === 5 + a.cols, JSON.stringify(s));
  await page.click('#ed-undo'); s = await page.evaluate(() => ({ cols: window.__ed.model.floor().cols }));
  check('undo shrinks it back', s.cols === a.cols * 2);
  // W: pick a teleporter, add two link pads by tapping, lines drawn, TEST sees both pads
  await page.evaluate(() => { const ed = window.__ed, m = ed.model; m.placeObject('tel', 40, 8); ed.sideTab = 'prop'; m.changed(false); ed.refresh(); ed.fit(); });
  await page.click('#ed-link-pads');
  for (const [cx, cy] of [[45, 12], [50, 4]]) { const q = await page.evaluate((a, b) => { const r = document.getElementById('ed-canvas').getBoundingClientRect(), p = window.__ed.cellToScreen(a, b); return { x: r.left + p.x, y: r.top + p.y }; }, cx, cy); await page.mouse.click(q.x, q.y); await sleep(100); }
  const tp = await page.evaluate(() => { const m = window.__ed.model, i = m.floor().objects.findIndex(o => o.t === 'tel'); return { pads: m.floor().objects[i].pads, text: document.getElementById('ed-tel-pads')?.textContent }; });
  check('W: tapping in link mode adds link pads to the teleporter', tp.pads && tp.pads.length === 2, JSON.stringify(tp));
  await page.keyboard.press('Escape'); await page.evaluate(() => window.__ed.fit()); await sleep(200);
  await page.screenshot({ path: 'qa/ed-ps-telelinks.png' });
  await page.click('#ed-play');
  await page.waitForFunction('window.__gy && window.__gy.sim().world.tick > 30', { timeout: 20000 });
  const g = await page.evaluate(() => { const sim = window.__gy.sim(), F = sim.level.floors[0], p = sim.world.players[0]; return { cols: F.cols, x: p.x, st: sim.level.stations.map(s => s.cx), pads: sim.level.telePads.length }; });
  check('TEST runs the grown map with the spawn and machines moved', g.cols === a.cols * 2 && Math.floor(g.x / 40) === 3 + a.cols && g.st.includes(5 + a.cols), JSON.stringify(g));
  check('W: TEST level has both link pads', g.pads === 2, String(g.pads));
  check('no page errors', !errs.length, errs.join(' | '));
} finally { await browser.close(); process.kill(-server.pid); }
console.log(fails ? 'EXPAND SMOKE: FAIL' : 'EXPAND SMOKE: ALL PASS'); process.exit(fails ? 1 : 0);
