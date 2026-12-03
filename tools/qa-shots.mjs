// QA screenshots + checks for the menu room, Keno rooms/walls, phone HUD (arrows, reload ring), game over.
// Run after `npx vite build`: node tools/qa-shots.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4188, URL0 = `http://127.0.0.1:${PORT}/`;
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const errsOf = page => { const e = []; page.on('pageerror', x => e.push(String(x.stack || x))); page.on('console', m => { if (m.type() === 'error') e.push('console ' + m.text().slice(0, 200)); }); return e; };
const menuMode = page => page.evaluate(() => window.__gy?.scene?.menu ? window.__gy.scene.menuS.mode : null);

// ---------- 1) phone: menu room ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage(); const errs = errsOf(page);
  await page.goto(URL0); await page.waitForFunction('window.__gyReady === true');
  await page.waitForFunction('window.__gy && window.__gy.scene.menu === true', null, { polling: 200, timeout: 15000 });
  await sleep(1500);
  await page.screenshot({ path: 'qa/menu-room-phone.png' });
  ok(await menuMode(page) === 'strapped', 'menu room starts strapped in the chair');
  ok(await page.evaluate(() => document.querySelectorAll('#mason,#room-bg,#room-floor').length === 0), 'painted Mason / room images are gone');
  const cdp = await ctx.newCDPSession(page);
  const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const L = { x: 90, y: 700, id: 1 }, R = { x: 300, y: 700, id: 2 };
  await T('touchStart', [L, R]);
  for (let i = 0; i < 26; i++) { const dx = i % 2 ? 40 : -40; await T('touchMove', [{ ...L, x: L.x + dx }, { ...R, x: R.x + dx }]); await sleep(70); }
  await T('touchEnd', []); await sleep(300);
  ok(await menuMode(page) === 'free', 'wiggling both sticks breaks him free');
  await T('touchStart', [{ x: 90, y: 700, id: 3 }]);
  for (let i = 1; i <= 6; i++) { await T('touchMove', [{ x: 90 + i * 12, y: 700, id: 3 }]); await sleep(40); }
  await sleep(900);
  const moved = await page.evaluate(() => { const p = window.__gy.sim().world.players[0]; return p.x - 260; });
  await page.screenshot({ path: 'qa/menu-room-walking.png' });
  await T('touchEnd', []); await sleep(200);
  ok(moved > 30, `he walks with the move stick (moved ${moved.toFixed(0)} px)`);
  // walk back (place him beside the chair) and press USE
  await page.evaluate(() => { const p = window.__gy.sim().world.players[0]; p.x = 270; p.y = 262; });
  await sleep(200);
  await page.tap('#t-use'); await sleep(400);
  ok(await menuMode(page) === 'seated', 'USE beside the chair sits him down');
  ok(await page.evaluate(() => window.__gy.sim().world.zombies.length === 0 && window.__gy.sim().world.round === 0), 'menu room never has zombies or rounds');
  // Play from the TV, then Main Menu returns to the room
  await page.tap('#m-play'); await sleep(300);
  await page.locator('#t-maps .mapbtn').first().tap(); await sleep(2500);
  ok(await page.evaluate(() => window.__gy.scene.menu === false && !document.getElementById('hud').classList.contains('hidden')), 'Play starts a real game with the HUD');
  ok(errs.length === 0, 'no page errors on the phone menu: ' + errs.join(' | '));
  await ctx.close();
}

// ---------- 2) desktop: menu room with keys, Keno rooms ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage(); const errs = errsOf(page);
  await page.goto(URL0); await page.waitForFunction('window.__gyReady === true');
  await page.waitForFunction('window.__gy && window.__gy.scene.menu === true', null, { polling: 200, timeout: 15000 });
  await sleep(1200);
  await page.screenshot({ path: 'qa/menu-room-desktop.png' });
  for (let i = 0; i < 12; i++) { for (const k of ['a', 'ArrowLeft']) await page.keyboard.down(k); await sleep(60); for (const k of ['a', 'ArrowLeft']) await page.keyboard.up(k); for (const k of ['d', 'ArrowRight']) await page.keyboard.down(k); await sleep(60); for (const k of ['d', 'ArrowRight']) await page.keyboard.up(k); }
  await sleep(200);
  ok(await menuMode(page) === 'free', 'A/D + arrows wiggle frees him on desktop');
  await page.keyboard.down('s'); await sleep(500); await page.keyboard.up('s'); await sleep(300);
  await page.screenshot({ path: 'qa/menu-room-desktop-free.png' });

  await page.evaluate(() => window.__gyStart('keno', 7)); await sleep(2500);
  await page.evaluate(() => { const s = window.__gy.scene; s.applyZoom('out'); const w = window.__gy.sim().world; w.power = true; w.doorsOpen = w.doorsOpen.map(() => true); });
  const rooms = [['lobby', 0, 40, 46], ['grand-foyer', 0, 40, 34], ['theater-seats', 0, 40, 20], ['theater-stage', 0, 30, 10], ['dressing-room', 0, 10, 18], ['alley', 0, 17, 40],
    ['bar-lounge', 0, 62, 40], ['backstage', 0, 68, 17], ['upper-hall', 1, 40, 25], ['projection-room', 2, 23, 15]];
  for (const [name, f, cx, cy] of rooms) {
    await page.evaluate(([f, cx, cy]) => { const w = window.__gy.sim().world, p = w.players[0]; w.roundState = 'break'; w.breakT = 99; w.zombies.length = 0; p.f = f; p.x = cx * 40 + 20; p.y = cy * 40 + 20; p.hp = p.maxhp; const s = window.__gy.scene; s.camX = p.x; s.camY = p.y; s.prev.clear(); }, [f, cx, cy]);
    await sleep(700);
    await page.screenshot({ path: `qa/room-${name}.png` });
  }
  ok(errs.length === 0, 'no page errors on desktop menu + Keno rooms: ' + errs.join(' | '));
  await ctx.close();
}

// ---------- 3) phone gameplay: arrows + reload ring, then game over ----------
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const page = await ctx.newPage(); const errs = errsOf(page);
  await page.goto(URL0); await page.waitForFunction('window.__gyReady === true');
  await page.evaluate(() => window.__gyStart('keno', 9)); await sleep(2500);
  await page.evaluate(() => { const w = window.__gy.sim().world; w.round = 4; w.roundState = 'break'; w.breakT = 0.1; w.players[0].inv = 999; });
  let shot = false;
  for (let i = 0; i < 40 && !shot; i++) {
    await sleep(500);
    const st = await page.evaluate(() => { const s = window.__gy.scene, p = window.__gy.sim().world.players[0]; if (p.reloadT <= 0) { const ws = p.weapons[p.cur]; if (ws && ws.res > 0) { ws.mag = 0; s.input2.latch.reload = true; } } return { arrows: s.arrows.length, rt: p.reloadT, ring: s.reloadTxt.visible }; });
    if (st.arrows > 0 && st.rt > 0.3 && st.ring) { await page.screenshot({ path: 'qa/phone-arrows-reload.png' }); console.log('     arrows', st.arrows, 'reload', st.rt.toFixed(2)); shot = true; }
  }
  ok(shot, 'phone gameplay shows off-screen arrows and the reload ring together');
  const arrowsMax = await page.evaluate(() => window.__gy.scene.arrows.length);
  ok(arrowsMax <= 4, 'never more than 4 arrows');
  await page.evaluate(() => { const p = window.__gy.sim().world.players[0]; p.inv = 0; p.hp = 1; p.maxhp = 1; });
  await page.waitForFunction(() => window.__gy.sim().world.mode === 'over', null, { polling: 300, timeout: 60000 }).catch(() => {});
  await sleep(600); await page.screenshot({ path: 'qa/gameover-fading.png' });
  await sleep(2600); await page.screenshot({ path: 'qa/gameover.png' });
  const go = await page.evaluate(() => ({ vis: !document.getElementById('scr-over').classList.contains('hidden'), ready: document.getElementById('scr-over').classList.contains('ready'), title: document.querySelector('.go-title')?.textContent, rounds: document.getElementById('o-round').textContent }));
  ok(go.vis && go.ready && /GAME OVER/i.test(go.title || ''), 'BO1-style GAME OVER screen: ' + JSON.stringify(go));
  await page.tap('#o-title'); await sleep(2500);
  ok(await page.evaluate(() => window.__gy.scene.menu === true && !document.getElementById('scr-title').classList.contains('hidden')), 'Main Menu goes back to the interrogation room');
  ok(errs.length === 0, 'no page errors in phone gameplay / game over: ' + errs.join(' | '));
  await ctx.close();
}
await browser.close();
console.log(fails.length ? `${fails.length} FAILED` : 'PASS all QA checks');
process.exit(fails.length ? 1 : 0);
