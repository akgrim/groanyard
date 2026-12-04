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
  // Y: touch - a two-finger gesture never paints; a second finger mid-stroke reverts the stroke; taps right after a pinch are ignored
  const y = await page.evaluate(async () => {
    const ed = window.__ed, m = ed.model, cv = document.getElementById('ed-canvas'), r = cv.getBoundingClientRect();
    ed.fit(); ed.setActive('walls', false); ed.paintCode = 'wall'; ed.subBrush = 8; ed.brush = 1; ed.setPs('brush');
    const wait = ms => new Promise(res => setTimeout(res, ms));
    const at = (cx, cy) => { const q = ed.cellToScreen(cx, cy); return { x: r.left + q.x, y: r.top + q.y }; };
    const ev = (type, id, q) => cv.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: q.x, clientY: q.y, bubbles: true, cancelable: true, button: 0 }));
    const walls = () => m.counts().wall, und = () => m.undoStack.length;
    const out = {};
    // 1) two fingers land 30 ms apart, pinch, lift
    let w0 = walls(), u0 = und();
    ev('pointerdown', 1, at(3, 12)); await wait(30); ev('pointerdown', 2, at(9, 12));
    ev('pointermove', 1, at(3, 13)); ev('pointermove', 2, at(10, 14)); await wait(120);
    ev('pointerup', 1, at(3, 13)); ev('pointerup', 2, at(10, 14));
    out.pinchPaints = walls() - w0; out.pinchUndo = und() - u0;
    // 2) right after the pinch, a tap is ignored
    w0 = walls(); ev('pointerdown', 3, at(5, 15)); await wait(120); ev('pointerup', 3, at(5, 15));
    out.tapAfterPinch = walls() - w0;
    await wait(300);
    // 3) a stroke that already painted is reverted by a second finger, with no undo entry
    w0 = walls(); u0 = und();
    ev('pointerdown', 4, at(2, 17)); await wait(20); for (let x = 2; x <= 8; x++) { ev('pointermove', 4, at(x, 17)); await wait(15); }
    out.painted = walls() - w0;
    ev('pointerdown', 5, at(12, 17)); await wait(20); ev('pointerup', 5, at(12, 17)); ev('pointerup', 4, at(8, 17));
    out.afterCancel = walls() - w0; out.cancelUndo = und() - u0;
    await wait(300);
    // 4) a plain single tap still paints after the short delay
    w0 = walls(); ev('pointerdown', 6, at(4, 19)); await wait(120); ev('pointerup', 6, at(4, 19));
    out.singleTap = walls() - w0;
    return out;
  });
  check('Y: a two-finger pinch paints nothing and adds no undo step', y.pinchPaints === 0 && y.pinchUndo === 0, JSON.stringify(y));
  check('Y: a tap right after a pinch is ignored', y.tapAfterPinch === 0);
  check('Y: a second finger mid-stroke reverts what it painted (no undo entry)', y.painted > 0 && y.afterCancel === 0 && y.cancelUndo === 0);
  check('Y: a normal single tap still paints', y.singleTap === 1);
  // Z: Select tool moves props and objects (mouse, touch, marquee, Ctrl+D, Delete, locked layer)
  const z = await page.evaluate(async () => {
    const ed = window.__ed, m = ed.model, cv = document.getElementById('ed-canvas');
    const wait = ms => new Promise(res => setTimeout(res, ms));
    m.placeProp('couch', 12 * 40, 15 * 40, true); const pi = m.props().length - 1;
    m.placeObject('perk', 16, 15); const oi = m.floor().objects.length - 1; m.sel = null; m.multi = [];
    ed.setPs('select'); ed.fit(); await wait(50);
    const r = cv.getBoundingClientRect(), scr = (wx, wy) => { const q = ed.cellToScreen(wx / 40 - 0.5, wy / 40 - 0.5); return { x: r.left + q.x, y: r.top + q.y }; };
    const pe = (type, id, q, kind, shift = false) => cv.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: kind, isPrimary: true, clientX: q.x, clientY: q.y, bubbles: true, cancelable: true, button: 0, shiftKey: shift }));
    const out = {}, u0 = m.undoStack.length, walls0 = m.counts().wall;
    // mouse drag the couch 2 cells right
    let a = scr(12 * 40, 15 * 40), b = scr(14 * 40 + 3, 15 * 40);
    pe('pointerdown', 1, a, 'mouse'); for (let k = 1; k <= 5; k++) pe('pointermove', 1, { x: a.x + (b.x - a.x) * k / 5, y: a.y }, 'mouse'); pe('pointerup', 1, b, 'mouse');
    out.mouseX = m.props()[pi].x; out.mouseUndo = m.undoStack.length - u0;
    // one finger drags the perk machine 2 cells down (no painting)
    a = scr(16.5 * 40, 15.5 * 40); b = scr(16.5 * 40, 17.5 * 40);
    pe('pointerdown', 2, a, 'touch'); await wait(100); for (let k = 1; k <= 5; k++) { pe('pointermove', 2, { x: a.x, y: a.y + (b.y - a.y) * k / 5 }, 'touch'); await wait(10); } pe('pointerup', 2, b, 'touch');
    out.touchY = m.floor().objects[oi].y; out.walls = m.counts().wall - walls0;
    await wait(300);
    // marquee around both, Ctrl+D, then Delete
    a = scr(10 * 40, 13 * 40); b = scr(19 * 40, 19 * 40);
    pe('pointerdown', 3, a, 'mouse'); pe('pointermove', 3, b, 'mouse'); pe('pointerup', 3, b, 'mouse');
    out.marquee = m.group().length;
    const nP = m.props().length, nO = m.floor().objects.length;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', ctrlKey: true, bubbles: true }));
    out.dup = [m.props().length - nP, m.floor().objects.length - nO];
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
    out.del = [m.props().length - nP, m.floor().objects.length - nO];
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    out.undoDel = [m.props().length - nP, m.floor().objects.length - nO];
    // a locked Props layer: tapping the couch selects nothing
    ed.lock.props = true; m.sel = null; m.multi = [];
    const cp = m.props()[pi]; a = scr(cp.x, cp.y); pe('pointerdown', 4, a, 'mouse'); pe('pointerup', 4, a, 'mouse');
    out.lockedSel = !!(m.sel && m.sel.kind === 'prop'); ed.lock.props = false;
    return out;
  });
  check('Z: mouse drag moves a prop with the Select tool (one undo step)', z.mouseX === 14 * 40 + 5 && z.mouseUndo === 1, JSON.stringify(z));
  check('Z: one finger drags a machine, nothing painted', z.touchY === 17 && z.walls === 0);
  check('Z: marquee selects both, Ctrl+D duplicates, Delete removes, undo brings back', z.marquee === 2 && z.dup[0] === 1 && z.dup[1] === 1 && z.del[0] === 0 && z.del[1] === 0 && z.undoDel[0] === 1 && z.undoDel[1] === 1);
  check('Z: locked layer items cannot be selected', z.lockedSel === false);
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
