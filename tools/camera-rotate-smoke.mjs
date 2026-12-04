// Rotate mid-game and assert the player stays at the screen centre. Run after `npx vite build`: node tools/camera-rotate-smoke.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
const PORT = 4197, URL0 = `http://127.0.0.1:${PORT}/`;
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })).newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto(URL0); await page.waitForFunction('window.__gyReady === true'); await sleep(800);
await page.evaluate(() => window.__gyStart('keno', 4)); await sleep(2500);
const probe = () => page.evaluate(() => {
  const sc = window.__gy.scene, cam = sc.cameras.main, p = sc.viewP, cv = document.querySelector('canvas'), r = cv.getBoundingClientRect();
  const pp = sc.lerpPos(-1 - p.id, p.x, p.y), wv = cam.worldView;
  const sx = (pp.x - wv.x) / wv.width * r.width, sy = (pp.y - wv.y) / wv.height * r.height;
  return { sx, sy, cw: r.width, ch: r.height, iw: innerWidth, ih: innerHeight, zoom: cam.zoom, camW: cam.width, camH: cam.height };
});
const centred = (s, tol = 4) => Math.abs(s.sx - s.cw / 2) <= tol && Math.abs(s.sy - s.ch / 2) <= tol;
const steps = [['portrait', 390, 844], ['landscape', 844, 390], ['portrait again', 390, 844], ['small landscape', 667, 375], ['desktop', 1280, 720]];
for (const mode of ['in', 'normal', 'out']) {
  await page.evaluate(m => window.__gy.scene.applyZoom(m), mode);
  for (const [name, w, h] of steps) {
    await page.setViewportSize({ width: w, height: h }); await sleep(900);
    // walk a little so the camera is in motion while we measure
    await page.evaluate(() => { const sc = window.__gy.scene, o = sc.input2.sample; if (!sc.input2.__w) { sc.input2.__w = 1; sc.input2.sample = function (...a) { const c = o.apply(this, a); return window.__walk ? { ...c, mx: 100, my: 40 } : c; }; } window.__walk = true; });
    await sleep(500); const moving = await probe(); await page.evaluate(() => { window.__walk = false; }); await sleep(700); const still = await probe();
    ok(still.cw === still.iw && still.ch === still.ih, `${mode}/${name}: canvas ${still.cw}x${still.ch} matches window ${still.iw}x${still.ih}`);
    ok(centred(still), `${mode}/${name}: player centred at rest (${still.sx.toFixed(1)},${still.sy.toFixed(1)} vs ${still.cw / 2},${still.ch / 2})`);
    if (mode === 'normal' && (name === 'landscape' || name === 'small landscape')) {
      // QA picture: phone landscape with thin guide lines through the exact screen centre
      await page.evaluate(() => { const d = document.createElement('div'); d.id = '__xh'; d.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:99999;background:linear-gradient(#0ff,#0ff) center/1px 100% no-repeat,linear-gradient(#0ff,#0ff) center/100% 1px no-repeat;opacity:.55'; document.body.appendChild(d); });
      await page.screenshot({ path: name === 'landscape' ? 'qa/landscape-centered.png' : 'qa/landscape-small-centered.png' });
      await page.evaluate(() => document.getElementById('__xh')?.remove());
    }
    ok(centred(moving, 6), `${mode}/${name}: player centred while moving (${moving.sx.toFixed(1)},${moving.sy.toFixed(1)})`);
  }
}
ok(errs.length === 0, 'no page errors ' + errs.join('|'));
await browser.close(); console.log(fails.length ? 'CAMERA: FAIL' : 'CAMERA: ALL PASS'); process.exit(fails.length ? 1 : 0);
