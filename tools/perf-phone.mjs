// Mid-range phone check: 390x844 @2x touch, CPU slowed 4x, round 8 horde. Reports average FPS.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const PORT = 4185, URL0 = `http://127.0.0.1:${PORT}/`;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = (await browser.pages())[0]; const errs = [];
pg.on('pageerror', e => errs.push(String(e)));
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.goto(URL0); await pg.waitForFunction('window.__gyReady === true', { polling: 300 });
const cdp = await pg.createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
for (const q of ['high', 'low']) {
  await pg.evaluate(q => { const s = JSON.parse(localStorage.getItem('groanyard_web_save') || '{}'); s.quality = q; localStorage.setItem('groanyard_web_save', JSON.stringify(s)); }, q);
  await pg.reload(); await pg.waitForFunction('window.__gyReady === true', { polling: 300 });
  await pg.evaluate(() => window.__gyStart('keno', 11)); await sleep(3000);
  await pg.evaluate(() => { const s = window.__gy.sim(), w = s.world; w.players[0].inv = 9999; w.round = 7; w.roundState = 'break'; w.breakT = 0.1; });
  await sleep(12000);
  const samples = [];
  for (let i = 0; i < 10; i++) { await sleep(500); samples.push(await pg.evaluate(() => [window.__gy.scene.fps, window.__gy.sim().world.zombies.length])); }
  const fps = samples.reduce((a, s) => a + s[0], 0) / samples.length, z = Math.max(...samples.map(s => s[1]));
  console.log(`lighting ${q}: ~${fps.toFixed(0)} fps with up to ${z} zombies (CPU x4 slower, software GPU)`);
}
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no page errors');
await browser.close(); process.exit(0);
