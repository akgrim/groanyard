// Quick screenshot pass: node tools/shots.mjs [prefix]. Serves dist/ via vite preview.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4181, URL0 = `http://127.0.0.1:${PORT}/`, P = process.argv[2] || 'b';
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
async function shoot(w, h, touch, name, fn) {
  const pg = await browser.newPage(); pg.on('pageerror', e => errs.push(name + ': ' + e));
  await pg.setViewport({ width: w, height: h, isMobile: touch, hasTouch: touch, deviceScaleFactor: touch ? 2 : 1 });
  await pg.goto(URL0, { waitUntil: 'load' }); await pg.waitForFunction('window.__gyReady === true', { timeout: 20000 });
  await sleep(600); await fn(pg); await pg.close();
}
await shoot(390, 844, true, 'phone', async pg => {
  await pg.screenshot({ path: `qa/${P}-phone-menu.png` });
  // egg: wiggle both arms free
  await pg.evaluate(() => { for (let i = 0; i < 24; i++) { for (const k of ['a', 'd', 'ArrowLeft', 'ArrowRight']) window.dispatchEvent(new KeyboardEvent('keydown', { key: k })); } });
  await sleep(300); await pg.screenshot({ path: `qa/${P}-phone-menu-escaped.png` });
  await pg.evaluate(() => window.__gyStart('keno', 7)); await sleep(5000);
  await pg.evaluate(() => { const s = window.__gy.sim(); s.world.players[0].inv = 999; s.world.players[0].points = 6420; s.world.round = 12; });
  await sleep(4000); await pg.screenshot({ path: `qa/${P}-phone-gameplay.png` });
});
await shoot(1280, 720, false, 'desk', async pg => {
  await pg.screenshot({ path: `qa/${P}-desktop-menu.png` });
  await pg.evaluate(() => window.__gyStart('keno', 7)); await sleep(4000);
  await pg.evaluate(() => { const s = window.__gy.sim(); s.world.players[0].inv = 999; s.world.doorsOpen.fill(true); s.updateReach(); s.world.round = 3; });
  await sleep(9000); await pg.screenshot({ path: `qa/${P}-desktop-gameplay.png` });
  await pg.evaluate(() => { const s = window.__gy.sim(), w = s.world, lv = s.level, p = w.players[0]; w.power = true; w.tele.phase = 'ready'; p.f = lv.teleStage.f; p.x = lv.teleStage.x; p.y = lv.teleStage.y; const r = s.telePrompt(p, 'stage'); if (r) s.useTele(p, r); });
  await sleep(3500); await pg.screenshot({ path: `qa/${P}-desktop-pap.png` });
});
console.log(errs.length ? 'ERRORS\n' + errs.join('\n') : 'no page errors');
await browser.close(); process.exit(0);
