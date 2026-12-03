// Headless browser smoke test: serves dist/, plays on desktop and phone sizes, takes screenshots,
// fails on any page error, and checks offline reload through the service worker.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const PORT = 4179, URL0 = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
const stopServer = () => { try { process.kill(-server.pid); } catch {} };
process.on('exit', stopServer);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; let failed = false;
const check = (name, ok, extra = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  (' + extra + ')' : ''}`); if (!ok) failed = true; };

async function waitServer() { for (let i = 0; i < 60; i++) { try { const r = await fetch(URL0); if (r.ok) return; } catch {} await sleep(250); } throw new Error('preview server did not start'); }

async function run() {
  await waitServer();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  try {
    // ---------- desktop ----------
    const page = await browser.newPage(); const errors = [];
    page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewport({ width: 1280, height: 720 });
    await page.goto(URL0, { waitUntil: 'load' });
    await page.waitForFunction('window.__gyReady === true', { timeout: 20000 });
    await page.screenshot({ path: 'qa/desktop-title.png' });
    await page.evaluate(() => window.__gyStart('keno', 12345));
    await page.waitForFunction('window.__gy && window.__gy.sim().world.tick > 30', { timeout: 20000 });
    await page.mouse.move(900, 300);
    await page.keyboard.down('d'); await sleep(600); await page.keyboard.up('d');
    await page.mouse.down(); await sleep(400); await page.mouse.up();
    await page.keyboard.down('w'); await sleep(500); await page.keyboard.up('w');
    await sleep(6000);
    const st = await page.evaluate(() => { const w = window.__gy.sim().world; return { tick: w.tick, round: w.round, zombies: w.zombies.length, fired: w.players[0].weapons[0].mag < 8 || w.players[0].weapons[0].res < 80, hash: window.__gy.hash(), renderer: window.__gy.scene.game.renderer.type }; });
    check('desktop: game runs (sim ticking)', st.tick > 150, `tick ${st.tick}`);
    check('desktop: round 1 started and zombies spawned', st.round >= 1 && st.zombies > 0, `round ${st.round}, zombies ${st.zombies}`);
    check('desktop: mouse fire works', st.fired);
    check('desktop: state hash available', /^[0-9a-f]{8}$/.test(st.hash), st.hash);
    // Overclocked view: let zombies come in for a busy shot
    await page.evaluate(() => { const s = window.__gy.sim(); s.world.players[0].inv = 999; s.world.doorsOpen.fill(true); s.updateReach(); });
    await sleep(9000);
    await page.mouse.move(700, 250); await page.mouse.down(); await sleep(700);
    await page.screenshot({ path: 'qa/keno-gameplay.png' });
    await page.mouse.up();
    // stairs: put the player at the bottom of the kitchen stairs and walk up
    await page.evaluate(() => {
      const s = window.__gy.sim(), st = s.level.stairs[0], p = s.world.players[0];
      p.x = (st.x + st.w / 2) * 40;
      p.y = (st.y + st.h) * 40 - 8;
      const c = { mx: 0, my: -100, aim: -1571, fire: 0, use: 0, reload: 0, swap: 0 };
      for (let i = 0; i < 50; i++) s.step([c]);
    });
    const fl = await page.evaluate(() => window.__gy.sim().world.players[0].f);
    check('desktop: walking up the stairs switches to the loft', fl === 1, `floor ${fl}`);
    await sleep(400); await page.screenshot({ path: 'qa/desktop-loft.png' });
    // pause
    await page.keyboard.press('Escape'); await sleep(200);
    const paused = await page.evaluate(() => !document.getElementById('scr-pause').classList.contains('hidden'));
    check('desktop: Esc pauses', paused);
    check('desktop: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    check('desktop: renderer', true, st.renderer === 2 ? 'WebGL' : 'Canvas');
    // debug overlay screenshot
    await page.goto(URL0 + '?debug', { waitUntil: 'load' });
    await page.waitForFunction('window.__gyReady === true', { timeout: 20000 });
    await page.evaluate(() => window.__gyStart('house', 777));
    await page.waitForFunction('window.__gy && window.__gy.sim().world.tick > 30', { timeout: 20000 });
    await page.evaluate(() => { const s = window.__gy.sim(); s.world.players[0].inv = 999; s.world.doorsOpen.fill(true); s.updateReach(); s.world.round = 7; s.startRound(8); });
    await page.mouse.move(640, 200); await sleep(9000);
    await page.screenshot({ path: 'qa/desktop-house-debug.png' });
    await page.close();

    // ---------- phone (landscape, touch) ----------
    const ph = await browser.newPage(); const perr = [];
    ph.on('pageerror', e => perr.push(String(e)));
    await ph.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ph.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
    await ph.goto(URL0, { waitUntil: 'load' });
    await ph.waitForFunction('window.__gyReady === true', { timeout: 20000 });
    await ph.screenshot({ path: 'qa/phone-title.png' });
    await ph.evaluate(() => window.__gyStart('house', 4242));
    await ph.waitForFunction('window.__gy && window.__gy.sim().world.tick > 30', { timeout: 20000 });
    await sleep(5000);
    const p0 = await ph.evaluate(() => { const p = window.__gy.sim().world.players[0]; return { x: p.x, y: p.y }; });
    // left-thumb move stick: drag right
    await ph.touchscreen.touchStart(150, 280); await ph.touchscreen.touchMove(205, 280);
    for (let i = 0; i < 12; i++) { await ph.touchscreen.touchMove(205 + (i % 2), 280); await sleep(60); }
    await ph.screenshot({ path: 'qa/phone-move.png' });
    await ph.touchscreen.touchEnd();
    const p1 = await ph.evaluate(() => { const p = window.__gy.sim().world.players[0]; return { x: p.x, y: p.y }; });
    check('phone: left thumb stick moves the player', p1.x - p0.x > 40, `moved ${Math.round(p1.x - p0.x)}`);
    // right-thumb aim stick: drag far = fire (turn auto-shoot off so this is a manual trigger)
    await ph.evaluate(() => { window.__gy.scene.input2.autoShoot = false; });
    const m0 = await ph.evaluate(() => { const w = window.__gy.sim().world.players[0].weapons[0]; return w.mag + w.res; });
    await ph.touchscreen.touchStart(650, 250); await ph.touchscreen.touchMove(700, 200);
    for (let i = 0; i < 10; i++) { await ph.touchscreen.touchMove(700 + (i % 2), 200); await sleep(60); }
    await ph.screenshot({ path: 'qa/phone-fire.png' });
    await ph.touchscreen.touchEnd();
    const m1 = await ph.evaluate(() => { const w = window.__gy.sim().world.players[0].weapons[0]; return w.mag + w.res; });
    check('phone: right thumb stick aims and fires', m1 < m0, `ammo ${m0} -> ${m1}`);
    const touchUi = await ph.evaluate(() => !document.getElementById('touch').classList.contains('hidden'));
    check('phone: touch buttons shown', touchUi);
    // portrait too
    await ph.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await sleep(1500); await ph.screenshot({ path: 'qa/phone-portrait.png' });
    check('phone: no page errors', perr.length === 0, perr.slice(0, 3).join(' | '));

    // ---------- offline ----------
    const off = await browser.newPage();
    await off.goto(URL0, { waitUntil: 'load' });
    await off.evaluate(() => navigator.serviceWorker.ready);
    await off.reload({ waitUntil: 'load' }); await sleep(1500); // second load fills the runtime cache
    await off.setOfflineMode(true);
    let offOk = false;
    try { await off.reload({ waitUntil: 'load' }); await off.waitForFunction('window.__gyReady === true', { timeout: 15000 }); await off.evaluate(() => window.__gyStart('house', 5)); await off.waitForFunction('window.__gy && window.__gy.sim().world.tick > 60', { timeout: 15000 }); offOk = true; } catch (e) { results.push('  offline detail: ' + e.message); }
    check('offline: reload with no network still starts a game', offOk);
  } finally { await browser.close(); stopServer(); }
}
run().then(() => { console.log(results.join('\n')); process.exit(failed ? 1 : 0); }).catch(e => { console.log(results.join('\n')); console.error('SMOKE ERROR', e); stopServer(); process.exit(1); });
