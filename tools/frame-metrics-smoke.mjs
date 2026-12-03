// Frame-time metric on a CPU-throttled phone profile (default 4x; GY_CPU=6 for 6x), round-7 horde, player walking in circles.
// Reports p50 / p95 / max frame ms and the count of frames over 50 ms; with the new build also the sim step cost and client correction metrics.
// node tools/frame-metrics-smoke.mjs [dist-dir]     (serves ./dist by default)
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
const DIR = process.argv[2] || '.', PORT = 4190 + Math.floor(Math.random() * 50), URL0 = `http://127.0.0.1:${PORT}/`, RATE = +(process.env.GY_CPU || 4);
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true, cwd: DIR });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = (await browser.pages())[0]; const errs = [];
pg.on('pageerror', e => errs.push(String(e)));
await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
await pg.goto(URL0); await pg.waitForFunction('window.__gyReady === true', { polling: 300 });
await pg.evaluate(() => window.__gyStart('keno', 11)); await sleep(2500);
const cdp = await pg.createCDPSession(); await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE });
await pg.evaluate(() => {
  const s = window.__gy.sim(), w = s.world, sc = window.__gy.scene; w.players[0].inv = 9999; w.doorsOpen.fill(true); s.updateReach?.(); w.round = 7; w.roundState = 'break'; w.breakT = 0.1;
  const o = sc.input2.sample; let k = 0; sc.input2.sample = function (...a) { k++; const c = o.apply(this, a); const ang = k / 40; return { ...c, mx: Math.round(Math.cos(ang) * 100), my: Math.round(Math.sin(ang) * 100), fire: 1 }; };
  window.__frames = []; let last = performance.now(); const f = t => { window.__frames.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f);
});
await sleep(8000); await pg.evaluate(() => { window.__frames.length = 0; });
await sleep(20000);
const r = await pg.evaluate(() => {
  const a = [...window.__frames].sort((x, y) => x - y), q = k => a[Math.min(a.length - 1, Math.floor(a.length * k))];
  return { n: a.length, p50: q(0.5), p95: q(0.95), max: a[a.length - 1], over50: a.filter(x => x > 50).length, over100: a.filter(x => x > 100).length, zombies: window.__gy.sim().world.zombies.length, perf: window.__gy.perf ? window.__gy.perf() : null };
});
console.log(`CPU x${RATE}: frames=${r.n} p50=${r.p50.toFixed(1)}ms p95=${r.p95.toFixed(1)}ms max=${r.max.toFixed(0)}ms over50ms=${r.over50} over100ms=${r.over100} zombies=${r.zombies}`);
if (r.perf) console.log('  sim step p95/max ms:', r.perf.stepP95.toFixed(1), r.perf.stepMax.toFixed(1));
console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no page errors');
await browser.close(); process.exit(0);
