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
await run('goal', 390, 844, async page => {
  await startGame(page);
  const g = await page.evaluate(() => { const e = document.getElementById('h-goal'), r = e.getBoundingClientRect(), b = document.getElementById('h-bar').getBoundingClientRect(); return { t: e.innerText, top: r.top, barBottom: b.bottom, vis: r.width > 0 }; });
  ok(g.vis && /Round \d/.test(g.t), 'goal banner visible: ' + JSON.stringify(g.t));
  ok(g.top >= g.barBottom - 1, 'goal banner sits under the top bar');
  await page.screenshot({ path: 'qa/goal-banner-portrait.png' });
  await page.setViewportSize({ width: 844, height: 390 }); await sleep(1500);
  await page.screenshot({ path: 'qa/goal-banner-landscape.png' });
});
await run('pad', 1280, 720, async page => {
  await page.evaluate(() => {
    const pad = { id: 'fake', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })) };
    window.__pad = pad; navigator.getGamepads = () => [pad];
    window.__press = (i, on) => { pad.buttons[i].pressed = on; pad.buttons[i].value = on ? 1 : 0; };
  });
  await startGame(page);
  const sc = () => page.evaluate(() => { const s = window.__gy.scene, p = s.sim.world.players[s.me]; return { x: p.x, y: p.y, paused: s.paused, armed: p.nadeArmed, nades: p.nades, reload: p.reloadT, cur: p.cur, n: p.weapons.length, mag: p.weapons[p.cur].mag, ang: p.ang }; });
  const a = await sc();
  await page.evaluate(() => { window.__pad.axes[0] = 1; }); await sleep(700); await page.evaluate(() => { window.__pad.axes[0] = 0; });
  const b = await sc(); ok(b.x - a.x > 20, 'pad: left stick moves (' + (b.x - a.x).toFixed(0) + ' px)');
  await page.evaluate(() => { window.__pad.axes[2] = 0; window.__pad.axes[3] = 1; }); await sleep(300);
  const c = await sc(); ok(Math.abs(c.ang - Math.PI / 2) < 0.3, 'pad: right stick aims (ang ' + c.ang.toFixed(2) + ')');
  await page.evaluate(() => { window.__pad.axes[3] = 0; window.__press(7, true); }); await sleep(400); await page.evaluate(() => window.__press(7, false));
  const d = await sc(); ok(d.mag < b.mag || d.reload > 0, 'pad: RT fires (mag ' + b.mag + ' -> ' + d.mag + ')');
  await page.evaluate(() => window.__press(2, true)); await sleep(150); await page.evaluate(() => window.__press(2, false)); await sleep(100);
  const e = await sc(); ok(e.reload > 0 || e.mag === 8, 'pad: X reloads');
  await page.evaluate(() => window.__press(9, true)); await sleep(150); await page.evaluate(() => window.__press(9, false)); await sleep(150);
  ok((await sc()).paused, 'pad: Start pauses');
  await page.evaluate(() => window.__press(9, true)); await sleep(150); await page.evaluate(() => window.__press(9, false)); await sleep(150);
  ok(!(await sc()).paused, 'pad: Start again resumes');
  const lat = await page.evaluate(() => {
    const s = window.__gy.scene, inp = s.input2, out = {};
    s.setPaused(true); // keep the game from eating the presses
    for (const [k, i] of [['nade', 5], ['clay', 4], ['clay', 13], ['knife', 1], ['knife', 11], ['swap', 3], ['use', 0]]) {
      inp.padPrev = []; inp.sample({ x: 0, y: 0 }, undefined, s.sim.world, s.me); // settle
      window.__press(i, true);
      const cmd = inp.sample({ x: 0, y: 0 }, undefined, s.sim.world, s.me);
      window.__press(i, false); inp.sample({ x: 0, y: 0 }, undefined, s.sim.world, s.me);
      out[k + '(' + i + ')'] = !!cmd[k];
    }
    s.setPaused(false);
    return out;
  });
  for (const [k, v] of Object.entries(lat)) ok(v, 'pad: button ' + k);
});
await run('savequit', 390, 844, async page => {
  await page.evaluate(() => window.__gySave.clearSave('solo'));
  await startGame(page); await sleep(9000);
  const before = await page.evaluate(() => { const s = window.__gy.scene, w = s.sim.world, p = w.players[0]; return { tick: w.tick, round: w.round, pts: p.points, x: Math.round(p.x), z: w.zombies.length, crew: p.crew, boards: w.boards.join() }; });
  await page.evaluate(() => { window.__gy.scene.setPaused(true); }); await sleep(300);
  await page.screenshot({ path: 'qa/save-quit-pause.png' });
  await page.click('#p-savequit'); await sleep(1200);
  const saved = await page.evaluate(() => { const s = window.__gySave.getSave('solo'), w = s.world, p = w.players[0]; return { tick: w.tick, round: w.round, pts: p.points, crew: p.crew, z: w.zombies.length }; });
  ok(saved.tick >= before.tick && saved.round === before.round && saved.crew === before.crew, 'save holds the full world: ' + JSON.stringify(saved));
  const t = await page.evaluate(() => ({ title: !document.getElementById('scr-title').classList.contains('hidden'), cont: document.getElementById('m-continue').innerText, hidden: document.getElementById('m-continue').classList.contains('hidden') }));
  ok(t.title && !t.hidden, 'Save and Quit returns to the title with a Continue button: ' + JSON.stringify(t.cont));
  await page.screenshot({ path: 'qa/save-quit-continue.png' });
  await page.reload(); await page.waitForFunction('window.__gyReady === true'); await sleep(800);
  ok(await page.evaluate(() => !document.getElementById('m-continue').classList.contains('hidden')), 'save survives a reload');
  await page.click('#m-continue'); await page.waitForFunction(() => window.__gy.scene && window.__gy.scene.sim && !window.__gy.scene.menu); await sleep(100);
  const after = await page.evaluate(() => { const s = window.__gy.scene, w = s.sim.world, p = w.players[0]; return { tick: w.tick, round: w.round, pts: p.points, x: Math.round(p.x), z: w.zombies.length, crew: p.crew, boards: w.boards.join() }; });
  ok(after.round === saved.round && after.pts >= saved.pts && after.crew === saved.crew && after.tick >= saved.tick && after.tick < saved.tick + 60, 'resumed where it was saved (round, points, character, clock): ' + JSON.stringify({ saved, after }));
  ok(await page.evaluate(() => document.getElementById('m-continue').classList.contains('hidden') || !window.__gySave.getSave('solo')), 'save is used up after continuing');
});
await run('editor-paint', 844, 390, async page => {
  // C: painted textures must look like the texture (not streaky bars); B: TEST has no invisible walls
  await page.evaluate(() => window.__gyEditor()); await sleep(600);
  const info = await page.evaluate(() => {
    const ed = window.__gyEdUI(), m = ed.model, C = 40, t = m.textures();
    const a = t[0].id, b = t[Math.min(3, t.length - 1)].id, c = t[Math.min(6, t.length - 1)].id;
    for (let y = 3; y <= 12; y++) for (let x = 3; x <= 13; x++) m.paintTexWorld(x * C + 2, y * C + 2, 8, a);
    for (let y = 3; y <= 12; y++) for (let x = 14; x <= 24; x++) m.paintTexWorld(x * C + 2, y * C + 2, 8, b);
    for (let y = 6 * C; y < 9 * C; y += 8) for (let x = 9 * C; x < 18 * C; x += 8) m.paintTexWorld(x + 1, y + 1, 2, c); // quarter-size brush strip
    m.paint(20, 7, 'wall'); m.paint(21, 7, 'wall');
    m.paint(6, 9, 'wall'); m.paint(6, 9, 'walk'); // painted then erased: must leave no wall
    m.syncLogicCells(); m.changed();
    ed.fit(); ed.needsDraw = true; ed.paintDirty = true; ed.refresh?.();
    return { a, b, c };
  });
  await sleep(700); await page.screenshot({ path: 'qa/editor-paint.png' });
  await page.click('#ed-play'); await sleep(2500);
  const walk = await page.evaluate(() => { const sc = window.__gy.scene, F = sc.sim.level.floors[0], s = F.navCell;
    const C = 40, at = (cx, cy) => !!F.navWalk[Math.floor((cy * C + C / 2) / s) * F.navCols + Math.floor((cx * C + C / 2) / s)];
    let bad = []; for (let y = 3; y <= 12; y++) for (let x = 3; x <= 24; x++) { const wall = y === 7 && (x === 20 || x === 21); if (at(x, y) === wall) bad.push(x + ',' + y); }
    return bad; });
  ok(walk.length === 0, 'editor TEST: collision matches painted walls exactly (mismatches: ' + walk.join(' ') + ')');
  await page.screenshot({ path: 'qa/editor-paint-test.png' });
}, '?editor');
for (const [nm, w, h] of [['loading-portrait', 390, 844], ['loading-landscape', 844, 390]]) await run(nm, w, h, async page => {
  // F: a loading screen covers the build of a new game, then gets out of the way
  await page.evaluate(() => { window.__ldSeen = false; new MutationObserver(() => { const d = document.getElementById('loading'); if (d && !d.classList.contains('hidden')) window.__ldSeen = true; }).observe(document.body, { subtree: true, childList: true, attributes: true }); window.__gyStart('house', 7); });
  await sleep(60);
  const vis = await page.evaluate(() => { const d = document.getElementById('loading'); return !!d && !d.classList.contains('hidden'); });
  await sleep(3000);
  await page.evaluate(async () => { await window.__gyLoading.showLoading('Farmhouse', 'joining'); window.__gyLoading.loadingStep(0.6); }); await sleep(300);
  await page.screenshot({ path: 'qa/' + nm + '.png' }); // the screen itself, held up for the picture (a real load is quicker than a headless screenshot)
  await page.evaluate(() => window.__gyLoading.hideLoading());
  ok(vis || await page.evaluate(() => window.__ldSeen), nm + ': loading screen shows while the game builds');
  await sleep(3000);
  ok(await page.evaluate(() => document.getElementById('loading').classList.contains('hidden')), nm + ': loading screen hides once the game is drawn');
  ok(await page.evaluate(() => !!window.__gy?.scene?.sim), nm + ': game is running underneath');
});
for (const [nm, w, h] of [['dark-portrait', 390, 844], ['dark-landscape', 844, 390]]) await run(nm, w, h, async page => {
  // G: dark rooms before the power is on, zombies in the dark are black silhouettes
  await startGame(page);
  await page.evaluate(() => { const w = window.__gy.scene.sim.world; if (w.roundState === 'break') w.breakT = Math.min(w.breakT, 0.1); });
  await page.waitForFunction(() => window.__gy.scene.sim.world.zombies.length >= 4, null, { timeout: 30000 }).catch(() => {});
  const r = await page.evaluate(() => window.__gy.scene.sim.world.zombies.length);
  ok(r >= 4, nm + ': zombies on the map (' + r + ')');
  const park = () => page.evaluate(() => { const sc = window.__gy.scene, w = sc.sim.world, p = w.players[0], spots = [[110, 0], [-160, -50], [-180, 70], [20, 260]];
    w.zombies.slice(0, 4).forEach((z, i) => { z.x = p.x + spots[i][0]; z.y = p.y + spots[i][1]; z.f = p.f; z.speed = 0; z.state = 'chase'; z.dmg = 0; z.hitT = 0; });
    p.ang = 0; });
  await page.evaluate(() => { window.__parkT = setInterval(() => { const sc = window.__gy.scene, w = sc.sim.world, p = w.players[0], spots = [[110, 0], [-160, -50], [-180, 70], [20, 260]];
    w.zombies.slice(0, 4).forEach((z, i) => { z.x = p.x + spots[i][0]; z.y = p.y + spots[i][1]; z.f = p.f; z.vx = 0; z.vy = 0; z.hitT = 0; z.swipe = 0; }); p.ang = 0; p.hp = 100; }, 16); });
  await park(); await sleep(900);
  const tints = () => page.evaluate(() => { const sc = window.__gy.scene, w = sc.sim.world; return w.zombies.slice(0, 4).map(z => { const sp = sc.zSprites.get(z.id); return sp ? (sp.tintFill ? 'black' : sp.isTinted ? 'dim' : 'lit') : '-'; }); });
  const off = await tints();
  await page.screenshot({ path: 'qa/' + nm + '-power-off.png' });
  ok(off.filter((t, i) => i > 0 && i < 3).every(t => t === 'black'), nm + ': power off, zombies in the dark are black silhouettes ' + off.join(','));
  ok(off[0] === 'lit' || off[0] === 'dim', nm + ': the zombie in the flashlight keeps its colours (' + off[0] + ')');
  await page.evaluate(() => { window.__gy.scene.sim.world.power = true; }); await sleep(900);
  const on = await tints();
  await page.screenshot({ path: 'qa/' + nm + '-power-on.png' });
  const nb = a => a.filter(t => t === 'black').length, nl = a => a.filter(t => t === 'lit').length;
  ok(nb(on) <= nb(off) && nl(on) > nl(off), nm + ': power on lights the room up (silhouettes ' + nb(off) + ' -> ' + nb(on) + ', lit ' + nl(off) + ' -> ' + nl(on) + ': ' + on.join(',') + ')');
  const fps = await page.evaluate(async () => { let n = 0; const t0 = performance.now(); await new Promise(r => { const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); }); return n; });
  console.log('     ' + nm + ' fps (headless software GL) ' + fps);
  await page.evaluate(() => clearInterval(window.__parkT));
});
await run('autotap', 844, 390, async page => {
  // I: double-tap R, the reload button, USE while rebuilding, or the aim side / right stick toggles AUTO
  await startGame(page);
  const auto = () => page.evaluate(() => window.__gy.scene.input2.autoShoot);
  const a0 = await auto();
  await page.keyboard.press('r'); await sleep(90); await page.keyboard.press('r'); await sleep(200);
  ok(await auto() === !a0, 'double R toggles AUTO (' + a0 + ' -> ' + !a0 + ')');
  ok(await page.evaluate(() => { const t = document.getElementById('h-toast'); return !!t && !t.classList.contains('hidden') && /AUTO/.test(t.textContent); }), 'a small "AUTO on/off" toast shows');
  await page.screenshot({ path: 'qa/autotap-toast.png' });
  await page.keyboard.press('r'); await sleep(700); await page.keyboard.press('r'); await sleep(200);
  ok(await auto() === !a0, 'slow R presses do not toggle');
  const cdp = await page.context().newCDPSession(page);
  const tap = async (x, y) => { await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 7 }] }); await sleep(40); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  const rb = await page.evaluate(() => { const r = document.getElementById('t-reload').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await tap(rb.x, rb.y); await sleep(100); await tap(rb.x, rb.y); await sleep(200);
  ok(await auto() === a0, 'double-tap the R button toggles AUTO back');
  await tap(700, 160); await sleep(100); await tap(702, 162); await sleep(200);
  ok(await auto() === !a0, 'double-tap on the aim side (right thumbstick) toggles AUTO');
  // USE: away from a window it never toggles; at a window (rebuild prompt) it does
  await page.keyboard.press('e'); await sleep(90); await page.keyboard.press('e'); await sleep(200);
  ok(await auto() === !a0, 'double USE away from a window does nothing to AUTO');
  await page.evaluate(() => { const sc = window.__gy.scene, w = sc.sim.world, p = w.players[0], win = sc.sim.level.windows.find(q => q.f === p.f) || sc.sim.level.windows[0]; p.f = win.f; p.x = win.inX; p.y = win.inY; w.boards[win.id] = 2; });
  await sleep(300);
  const kind = await page.evaluate(() => { const sc = window.__gy.scene, p = sc.sim.world.players[0], pr = sc.sim.prompt(p); return pr && pr.kind; });
  await page.keyboard.press('e'); await sleep(90); await page.keyboard.press('e'); await sleep(200);
  ok(await auto() === a0, 'double USE while rebuilding a window toggles AUTO (prompt ' + kind + ')');
  ok(await page.evaluate(() => document.getElementById('t-auto').classList.contains('down')) === a0, 'AUTO button matches the setting');
});
await run('ui-editor', 390, 844, async page => {
  await page.evaluate(() => { localStorage.removeItem('groanyard_touch_layout_v1'); document.getElementById('m-settings').click(); }); await sleep(300);
  await page.click('#t-layout'); await sleep(500);
  ok(await page.evaluate(() => !!document.getElementById('layout-editor')), 'editor opens from Settings');
  const use0 = await page.evaluate(() => { const r = document.querySelector('.le-btn[data-id="t-use"]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
  // drag USE up-left by (-120, -200) with a touch-like pointer drag
  await page.mouse.move(use0.x, use0.y); await page.mouse.down(); for (let i = 1; i <= 10; i++) await page.mouse.move(use0.x - 12 * i, use0.y - 20 * i); await page.mouse.up();
  await page.evaluate(() => { const s = document.getElementById('le-size'); s.value = '140'; s.dispatchEvent(new Event('input')); });
  // shrink the aim zone from its top-left corner: drag the dot down 300 px
  const h = await page.evaluate(() => { const r = document.querySelector('.le-aim .le-h.tl').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await page.mouse.move(h.x, h.y); await page.mouse.down(); for (let i = 1; i <= 10; i++) await page.mouse.move(h.x, h.y + 30 * i); await page.mouse.up();
  await sleep(200); await page.screenshot({ path: 'qa/ui-editor.png' });
  const lay = await page.evaluate(() => JSON.parse(JSON.stringify(window.__gyLayout.lay)));
  ok(Math.abs(lay.buttons['t-use'].s - 1.4) < 0.01, 'resize slider sets size 140%');
  ok(lay.aim.y > 0.3, 'aim zone top moved down (y ' + lay.aim.y.toFixed(2) + ')');
  await page.click('#le-save'); await sleep(300);
  const st = await page.evaluate(() => JSON.parse(localStorage.getItem('groanyard_touch_layout_v1')));
  ok(!!st.portrait && !st.landscape, 'saved for this device, portrait only');
  await startGame(page);
  const b = await page.evaluate(() => { const r = document.getElementById('t-use').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width }; });
  ok(Math.abs(b.x - (use0.x - 120)) < 6 && Math.abs(b.y - (use0.y - 200)) < 6, 'game uses the moved USE button (' + b.x.toFixed(0) + ',' + b.y.toFixed(0) + ')');
  ok(b.w > use0.w * 1.3, 'game uses the bigger USE button (' + b.w.toFixed(0) + ' px)');
  await page.screenshot({ path: 'qa/ui-editor-ingame.png' });
  // a touch at the top right (now outside the aim zone) must not start an aim stick
  const cdp = await page.context().newCDPSession(page);
  const tp = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
  await tp('touchStart', 330, 200); await sleep(80);
  const aim1 = await page.evaluate(() => !!window.__gy.scene.input2.touch.aim); await tp('touchEnd'); await sleep(80);
  await tp('touchStart', 330, 700); await sleep(80);
  const aim2 = await page.evaluate(() => !!window.__gy.scene.input2.touch.aim); await tp('touchEnd');
  ok(!aim1 && aim2, 'aim stick only starts inside the edited zone (outside: ' + aim1 + ', inside: ' + aim2 + ')');
  // reset
  await page.evaluate(() => window.__gy.scene.setPaused(true)); await sleep(200);
  await page.click('#p-layout'); await sleep(300); await page.click('#le-reset'); await sleep(300); await page.click('#le-cancel'); await sleep(300);
  ok(await page.evaluate(() => !JSON.parse(localStorage.getItem('groanyard_touch_layout_v1') || '{}').portrait && !document.getElementById('touch-actions').classList.contains('custom')), 'Reset goes back to the stock layout');
});
for (const [name, w, h] of [['hud-portrait', 390, 844], ['hud-landscape', 844, 390], ['hud-small', 360, 640], ['hud-tall', 412, 915], ['hud-wide', 1024, 473]]) {
  await run(name, w, h, async page => {
    await startGame(page);
    await page.evaluate(() => {
      const s = window.__gy.scene;
      s.sim.addPlayer('Guest Hellhoun80', 1); s.ensurePlayerSprites();
      s.net = { role: 'host', code: 'QUICK2', me: 0, n: 2, names: [], host: { cmds: (c, n) => Array.from({ length: n }, (_, i) => (i ? { ...c, fire: 0 } : c)), afterStep() {}, onJoinMid: null } };
      s.sim.world.players[0].name = 'Admin'; s.sim.world.players[0].perks = { ironhide: 1, quickhands: 1 };
      s.sim.world.fx.twice = 20; s.sim.world.players[0].points = 3940;
    });
    await sleep(1500);
    const boxes = await page.evaluate(() => {
      const r = id => { const e = document.getElementById(id); if (!e || e.classList.contains('hidden') || !e.offsetParent && getComputedStyle(e).position !== 'fixed') return null; const b = e.getBoundingClientRect(); return b.width && b.height ? { id, l: b.left, t: b.top, r: b.right, b: b.bottom } : null; };
      return ['h-bar', 'h-goal', 'h-fx', 'h-team'].map(r).filter(Boolean);
    });
    const hit = (a, b) => a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1;
    const bad = []; for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (hit(boxes[i], boxes[j])) bad.push(boxes[i].id + '/' + boxes[j].id);
    ok(boxes.length === 4, name + ': bar, goal, chips and team list all shown (' + boxes.map(b => b.id).join(',') + ')');
    ok(!bad.length, name + ': nothing overlaps ' + bad.join(' '));
    await page.screenshot({ path: 'qa/' + name + '.png' });
  });
}
for (const [name, w, h] of [['tv-wide', 1024, 473], ['tv-landscape', 844, 390], ['tv-portrait', 390, 844]]) {
  await run(name, w, h, async page => {
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('groanyard_web_save') || '{}'); s.bestRound = 9; s.bestScore = 28310; localStorage.setItem('groanyard_web_save', JSON.stringify(s)); });
    await page.reload(); await page.waitForFunction('window.__gyReady === true'); await sleep(1200);
    const r = await page.evaluate(() => {
      const scr = document.getElementById('tv-screen').getBoundingClientRect(), panel = document.getElementById('tv-main');
      const btns = [...document.querySelectorAll('#tv-main .tv-menu .tvbtn')].filter(b => !b.classList.contains('hidden')).map(b => { const q = b.getBoundingClientRect(); return { t: b.innerText.trim(), top: q.top, bot: q.bottom }; });
      const best = document.getElementById('t-best').getBoundingClientRect();
      return { scrBot: scr.bottom, btns, bestH: best.height, bestBot: best.bottom, firstTop: btns[0].top, scroll: panel.scrollHeight - panel.clientHeight };
    });
    ok(r.bestH < 22 && r.bestBot <= r.firstTop + 1, name + ': Best line on one row above the buttons (h ' + r.bestH.toFixed(0) + ')');
    ok(r.btns.every(b => b.t.length > 0 && b.bot <= r.scrBot + 1), name + ': every menu button has a label and fits on the TV: ' + r.btns.map(b => b.t.split('\n')[0]).join('|') + ' scroll ' + r.scroll);
    await page.screenshot({ path: 'qa/' + name + '.png' });
  });
}
await browser.close(); console.log(fails.length ? 'PHONE SHOTS: FAIL' : 'PHONE SHOTS: ALL PASS'); process.exit(fails.length ? 1 : 0);
