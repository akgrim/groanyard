// Phone HUD bar + title + broken window QA. Run after `npx vite build`: node tools/hud-shots.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4193, URL0 = `http://127.0.0.1:${PORT}/`;
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
for (const [tag, vp] of [['portrait', { width: 390, height: 844 }], ['landscape', { width: 844, height: 390 }]]) {
  const page = await (await browser.newContext({ viewport: vp, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  await page.goto(URL0); await page.waitForFunction('window.__gyReady === true');
  await sleep(1500); await page.screenshot({ path: `qa/title-phone-${tag}.png` });
  ok(await page.evaluate(() => { const b = document.getElementById('t-use'); return !b || getComputedStyle(b).display === 'none' || b.offsetParent === null; }), `${tag}: title USE button hidden while nothing usable`);
  await page.evaluate(() => window.__gyStart('keno', 3)); await sleep(2500);
  await page.evaluate(() => { const w = window.__gy.sim().world, p = w.players[0]; w.roundState = 'break'; w.breakT = 9999; w.zombies.length = 0; p.inv = 9999; p.points = 12340; p.hp = p.maxhp * 0.6;
    p.weapons.push({ id: 'raygum', mag: 20, res: 160, up: false, upT: 0 }); p.perks = { ironhide: true, quickhands: true, doubletap: true }; });
  await sleep(600);
  const r = await page.evaluate(() => {
    const bar = document.getElementById('h-bar').getBoundingClientRect();
    const secs = [...document.querySelectorAll('#h-bar > *')].map(e => { const b = e.getBoundingClientRect(); return { id: e.id || e.className, l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width }; });
    let overlap = 0; for (let i = 0; i < secs.length; i++) for (let j = i + 1; j < secs.length; j++) { const a = secs[i], c = secs[j]; if (a.l < c.r - 1 && c.l < a.r - 1 && a.t < c.b - 1 && c.t < a.b - 1) overlap++; }
    const out = secs.filter(s => s.l < -1 || s.r > innerWidth + 1 || s.w < 4).map(s => s.id);
    const want = ['h-portrait', 'h-hp', 'h-chalk', 'h-points', 'h-wimg', 'h-ammo', 'h-perks', 'h-pause'].filter(id => { const e = document.getElementById(id); return !e || !e.closest('#h-bar') || e.getBoundingClientRect().width <= 0; });
    return { h: bar.height, overlap, out, missing: want, perks: document.querySelectorAll('#h-perks .perk').length, pts: document.getElementById('h-points').textContent };
  });
  ok(r.overlap === 0 && r.out.length === 0 && r.missing.length === 0, `${tag}: top bar has health, round, points, weapon, ammo, perks, portrait on screen with no overlaps ${JSON.stringify(r)}`);
  ok(r.h <= (tag === 'portrait' ? 110 : 52), `${tag}: bar stays compact (${Math.round(r.h)} px)`);
  ok(r.perks === 3 && r.pts === '12,340', `${tag}: perks and points shown`);
  const before = await page.evaluate(() => window.__gy.sim().world.players[0].cur);
  await page.tap('#h-wimg'); await sleep(500);
  const after = await page.evaluate(() => window.__gy.sim().world.players[0].cur);
  ok(after !== before, `${tag}: tapping the weapon image swaps weapons (${before} -> ${after})`);
  await sleep(400);
  await page.screenshot({ path: `qa/hud-phone-${tag}.png` });
  if (tag === 'portrait') {
    // a window with every board torn off: still framed, still blocks the player
    const blocked = await page.evaluate(async () => {
      const sim = window.__gy.sim(), w = sim.world, lv = sim.level, p = w.players[0];
      const win = lv.windows.find(v => v.f === 0 && w.winActive[v.id]) || lv.windows[0];
      w.boards[win.id] = 0; p.f = win.f; p.x = win.inX; p.y = win.inY; window.__gy.scene.applyZoom('in'); window.__gy.scene.prev.clear();
      return { id: win.id, walk: sim.pWalk(lv.floors[win.f], win.cells[0][1] * lv.floors[win.f].cols + win.cells[0][0]) };
    });
    await sleep(800); await page.screenshot({ path: 'qa/window-broken-phone.png' });
    ok(!blocked.walk, 'broken window cell is not walkable for players ' + JSON.stringify(blocked));
    await page.evaluate(() => window.__gy.scene.applyZoom('normal'));
    // power-ups: one in view, two off-screen -> mini-icon arrows (not counted in the zombie arrows), shimmer on
    const pu = await page.evaluate(async () => {
      const sim = window.__gy.sim(), w = sim.world, p = w.players[0], lv = sim.level;
      p.f = 0; p.x = 40.5 * 40; p.y = 46.5 * 40; w.zombies.length = 0; window.__gy.scene.prev.clear();
      w.drops.push({ id: 901, type: 'fullclip', x: p.x + 80, y: p.y - 60, f: 0, t: 30 }, { id: 902, type: 'onetap', x: p.x + 1400, y: p.y - 300, f: 0, t: 30 }, { id: 903, type: 'firesale', x: p.x - 900, y: p.y + 900, f: 0, t: 30 },
        { id: 904, type: 'twicenice', x: p.x - 140, y: p.y + 40, f: 0, t: 30 }, { id: 905, type: 'bigboom', x: p.x + 150, y: p.y + 60, f: 0, t: 30 }, { id: 906, type: 'boardblitz', x: p.x - 60, y: p.y - 110, f: 0, t: 30 });
      await new Promise(r => setTimeout(r, 700));
      const sc = window.__gy.scene;
      return { arrows: sc.powerArrows.length, types: sc.powerArrows.map(a => a.type).join(','), zArrows: sc.arrows.length, hum: window.__gyAU.isPowerHumOn() };
    });
    await page.screenshot({ path: 'qa/powerups-phone.png' });
    ok(pu.arrows >= 2 && /onetap/.test(pu.types) && pu.zArrows === 0, 'off-screen power-ups get their own mini-icon arrows ' + JSON.stringify(pu));
    const hum2 = await page.evaluate(async () => { window.__gy.sim().world.drops.length = 0; await new Promise(r => setTimeout(r, 400)); return window.__gyAU.isPowerHumOn(); });
    ok(!hum2, 'power-up shimmer stops when no power-up is left');
    // the theater staircase up to Keno hall, and its top on the upper floor
    for (const [f, x, y, name] of [[0, 57.5, 27.6, 'stairs-theater-phone'], [1, 57.5, 22, 'stairs-upper-landing-phone']]) {
      await page.evaluate(([f, x, y]) => { const sim = window.__gy.sim(), p = sim.world.players[0]; p.f = f; p.x = x * 40; p.y = y * 40; window.__gy.scene.prev.clear(); }, [f, x, y]);
      await sleep(700); await page.screenshot({ path: `qa/${name}.png` });
    }
  }
  ok(errs.length === 0, `${tag}: no page errors ` + errs.join(' | '));
  await page.context().close();
}
await browser.close();
console.log(fails.length ? `HUD: ${fails.length} FAILED` : 'HUD: ALL PASS'); process.exit(fails.length ? 1 : 0);
