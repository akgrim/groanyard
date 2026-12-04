// Headless browser check of the map editor: real file uploads, painting, placing, pinch/wheel zoom,
// undo, stairs, export/downloads, IndexedDB autosave, play-test and back. Screenshots go to qa/.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const PORT = 4181, URL0 = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const DL = resolve('qa/downloads'), FX = resolve('qa/fixtures');
rmSync(DL, { recursive: true, force: true }); mkdirSync(DL, { recursive: true }); mkdirSync(FX, { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
const stopServer = () => { try { process.kill(-server.pid); } catch {} };
process.on('exit', stopServer);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = []; let failed = false;
const check = (name, ok, extra = '') => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  (' + extra + ')' : ''}`); if (!ok) failed = true; };
async function waitServer() { for (let i = 0; i < 60; i++) { try { const r = await fetch(URL0); if (r.ok) return; } catch {} await sleep(250); } throw new Error('preview server did not start'); }

// Draw a test background and a matching colour collision picture (24 x 16 cells at 32 px) in the browser.
async function makePictures(page) {
  const out = await page.evaluate(() => {
    const K = 32, COLS = 24, ROWS = 16;
    const mk = () => { const c = document.createElement('canvas'); c.width = COLS * K; c.height = ROWS * K; return [c, c.getContext('2d')]; };
    const [bg, b] = mk(), [col, k] = mk();
    b.fillStyle = '#3c4a2e'; b.fillRect(0, 0, bg.width, bg.height);                 // grass
    b.fillStyle = '#6b4f33'; b.fillRect(2 * K, 2 * K, 20 * K, 12 * K);               // wood floor
    for (let y = 2 * K; y < 14 * K; y += 12) { b.fillStyle = '#5d442b'; b.fillRect(2 * K, y, 20 * K, 2); }
    b.fillStyle = '#857766'; b.fillRect(16 * K, 4 * K, 2 * K, 4 * K);                // stair boards
    k.fillStyle = '#fff'; k.fillRect(0, 0, col.width, col.height);
    const cell = (x, y, c) => { k.fillStyle = c; k.fillRect(x * K, y * K, K, K); };
    for (let x = 2; x <= 21; x++) { cell(x, 2, '#ff0000'); cell(x, 13, '#ff0000'); b.fillStyle = '#2a2420'; b.fillRect(x * K, 2 * K, K, K); b.fillRect(x * K, 13 * K, K, K); }
    for (let y = 2; y <= 13; y++) { cell(2, y, '#ff0000'); cell(21, y, '#ff0000'); cell(12, y, '#ff0000'); b.fillStyle = '#2a2420'; b.fillRect(2 * K, y * K, K, K); b.fillRect(21 * K, y * K, K, K); b.fillRect(12 * K, y * K, K, K); }
    cell(2, 7, '#00ff00'); cell(2, 8, '#00ff00'); cell(7, 13, '#00ff00'); cell(21, 10, '#00ff00');
    cell(12, 7, '#0000ff'); cell(12, 8, '#0000ff');
    for (let y = 4; y <= 7; y++) { cell(16, y, '#ffff00'); cell(17, y, '#ffff00'); }
    cell(6, 6, '#00ffff');
    return { bg: bg.toDataURL('image/png').split(',')[1], col: col.toDataURL('image/png').split(',')[1] };
  });
  writeFileSync(FX + '/test-bg.png', Buffer.from(out.bg, 'base64'));
  writeFileSync(FX + '/test-collision.png', Buffer.from(out.col, 'base64'));
}
const clickText = (page, text, scope = 'body') => page.evaluate((t, s) => { const b = [...document.querySelectorAll(s + ' button')].find(x => x.textContent.trim() === t); if (!b) return false; b.click(); return true; }, text, scope);
async function cellXY(page, cx, cy) { return page.evaluate((a, b) => { const r = document.getElementById('ed-canvas').getBoundingClientRect(), p = window.__ed.cellToScreen(a, b); return { x: r.left + p.x, y: r.top + p.y }; }, cx, cy); }
const st = page => page.evaluate(() => { const m = window.__ed.model, f = m.floor(); return { floors: m.map.floors.length, fi: m.fi, cols: f.cols, rows: f.rows, win: f.windows.length, doors: f.doors.length, stairs: f.stairs.length, objs: f.objects.map(o => o.t), walls: m.counts().wall, z: window.__ed.cam.z, undo: m.undoStack.length, bg: !!f.bg, sel: m.sel }; });

async function run() {
  await waitServer();
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    // ---------- desktop ----------
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('dialog', d => d.accept());
    const cdp = await page.createCDPSession(); await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });
    await page.setViewport({ width: 1366, height: 800 });
    await page.goto(URL0, { waitUntil: 'load' });
    await page.waitForFunction('window.__gyReady === true', { timeout: 20000 });
    await makePictures(page);
    await page.click('#t-editor');
    await page.waitForFunction('window.__ed && !document.getElementById("editor").classList.contains("hidden")', { timeout: 10000 });
    check('desktop: Map editor opens from the title screen', true);
    await page.evaluate(() => { window.__ed.sideTab = 'map'; window.__ed.refresh(); });
    const bgIn = await page.$('#ed-in-bg'); await bgIn.uploadFile(FX + '/test-bg.png');
    await page.waitForFunction('window.__ed.model.floor().bg', { timeout: 10000 });
    const colIn = await page.$('#ed-in-col'); await colIn.uploadFile(FX + '/test-collision.png');
    await page.waitForFunction('window.__ed.model.counts().wall > 0', { timeout: 10000 });
    let s = await st(page);
    await page.evaluate(() => { window.__ed.sideTab = 'swatches'; window.__ed.refresh(); });
    check('import: background picture sets the floor size', s.bg && s.cols === 24 && s.rows === 16, `${s.cols}x${s.rows}`);
    check('import: collision picture auto-groups windows, door, stairs', s.win === 3 && s.doors === 1 && s.stairs === 1, `windows ${s.win}, doors ${s.doors}, stairs ${s.stairs}`);
    const links = await page.evaluate(() => window.__ed.model.doorLinks()[0]);
    check('import: the door links the two rooms', JSON.stringify(links) === '["Area 1","Area 2"]', JSON.stringify(links));
    // place a wall gun and change its weapon in the property sheet
    await clickText(page, 'Place'); await clickText(page, 'Wall gun', '#ed-side');
    let p = await cellXY(page, 4, 4); await page.mouse.click(p.x, p.y);
    s = await st(page);
    check('place: a wall gun in the open floor is refused (walls only)', !s.objs.includes('gun'), s.objs.join(','));
    const wc = await page.evaluate(() => { const f = window.__ed.model.floor(); for (let y = 1; y < f.rows - 1; y++) for (let x = 1; x < f.cols - 1; x++) if (f.cells[y * f.cols + x] === 1 && f.cells[y * f.cols + x + 1] === 0 && f.cells[y * f.cols + x - 1] === 1) return { x, y }; return null; });
    p = await cellXY(page, wc.x, wc.y); await page.mouse.click(p.x, p.y);
    s = await st(page);
    const gpos = await page.evaluate(() => { const o = window.__ed.model.floor().objects.find(o => o.t === 'gun'); return o && { x: o.x, y: o.y }; });
    check('place: tapping a wall hangs the gun on the open cell in front of it', gpos && gpos.x === wc.x + 1 && gpos.y === wc.y, JSON.stringify([wc, gpos]));
    check('place: tap places a wall gun and selects it', s.objs.includes('gun') && s.sel && s.sel.kind === 'obj', s.objs.join(','));
    await page.evaluate(() => { const sel = [...document.querySelectorAll('#ed-side select')][0]; sel.value = 'buzzline'; sel.dispatchEvent(new Event('change')); });
    const gun = await page.evaluate(() => window.__ed.model.floor().objects.find(o => o.t === 'gun'));
    check('property sheet: weapon change updates price and ammo price', gun.weapon === 'buzzline' && gun.cost > 0 && gun.ammo === Math.ceil(gun.cost / 2), `${gun.weapon} $${gun.cost} ammo $${gun.ammo}`);
    for (const [name, cx, cy] of [['Perk machine', 8, 4], ['Power switch', 14, 11], ['Mystery Box spot', 10, 11], ['Pack-a-Lunch', 19, 11], ['Zombie spawn point', 0, 0]]) { if (name === 'Zombie spawn point') await page.evaluate(() => window.__ed.setActive('spawns')); await clickText(page, name, '#ed-side'); p = await cellXY(page, cx, cy); await page.mouse.click(p.x, p.y); }
    // select the window and set its direction from the property sheet
    await clickText(page, 'Select'); p = await cellXY(page, 2, 7); await page.mouse.click(p.x, p.y);
    await clickText(page, '↓ S', '#ed-side');
    const wdir = await page.evaluate(() => window.__ed.model.floor().windows.find(w => w.cells.some(c => c[0] === 2 && c[1] === 7)).dir);
    check('select: window property sheet sets the spawn direction', wdir === 's', wdir);
    await clickText(page, '↑ N', '#ed-side'); await clickText(page, 'Rotate', '#ed-side'); await clickText(page, 'Rotate', '#ed-side'); await clickText(page, 'Rotate', '#ed-side');
    // drag-move the gun one cell right
    p = await cellXY(page, gpos.x, gpos.y); const q = await cellXY(page, gpos.x, gpos.y + 1);
    await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(q.x, q.y, { steps: 5 }); await page.mouse.up();
    const g2 = await page.evaluate(() => window.__ed.model.floor().objects.find(o => o.t === 'gun'));
    check('select: dragging moves the selected object', g2.x === gpos.x && g2.y === gpos.y + 1, `${g2.x},${g2.y}`);
    // paint a wall stroke, then undo it
    const w0 = (await st(page)).walls;
    await clickText(page, 'Brush'); await clickText(page, 'Wall', '#ed-side');
    p = await cellXY(page, 4, 10); const p2 = await cellXY(page, 9, 10);
    await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p2.x, p2.y, { steps: 8 }); await page.mouse.up();
    const w1 = (await st(page)).walls;
    check('paint: a dragged brush stroke paints a wall line', w1 - w0 === 6, `+${w1 - w0} wall cells`);
    await page.click('#ed-undo');
    check('undo: the stroke is undone', (await st(page)).walls === w0);
    await page.click('#ed-redo'); await page.click('#ed-undo');
    // erase brush
    await clickText(page, 'Walkable / erase', '#ed-side'); p = await cellXY(page, 21, 10); await page.mouse.click(p.x, p.y);
    check('erase: erasing a window cell removes that window', (await st(page)).win === 2);
    await page.click('#ed-undo');
    // wheel zoom
    const z0 = (await st(page)).z; p = await cellXY(page, 12, 8); await page.mouse.move(p.x, p.y); await page.mouse.wheel({ deltaY: -400 }); await sleep(100);
    const z1 = (await st(page)).z;
    check('mouse wheel zooms in', z1 > z0 * 1.3, `${z0.toFixed(2)} -> ${z1.toFixed(2)}`);
    await page.mouse.wheel({ deltaY: 400 }); await sleep(100);
    // delete key
    await clickText(page, 'Select'); p = await cellXY(page, 0, 0); await page.mouse.click(p.x, p.y); await page.keyboard.press('Delete');
    check('Delete key removes the selected object', !(await st(page)).objs.includes('zspawn'));
    await page.click('#ed-undo');
    // stairs on a single-floor map add a second floor
    await clickText(page, 'Stairs (drag a box)', '#ed-side');
    p = await cellXY(page, 4, 7); const p3 = await cellXY(page, 5, 9);
    await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p3.x, p3.y, { steps: 4 }); await page.mouse.up();
    s = await st(page);
    check('stairs: dragging a stairs box adds them (and a floor if needed)', s.stairs === 2 && s.floors === 2, `stairs ${s.stairs}, floors ${s.floors}`);
    await clickText(page, '→ E', '#ed-side');
    await clickText(page, 'Done', '#ed-side');
    await page.evaluate(() => window.__ed.fit()); await sleep(200);
    await page.screenshot({ path: 'qa/editor-desktop.png' });
    // upper floor shows the landings
    await page.select('#ed-floor', '1'); await sleep(200);
    check('floors: switching to floor 2 works', (await st(page)).fi === 1);
    await page.screenshot({ path: 'qa/editor-desktop-floor2.png' });
    await page.select('#ed-floor', '0');
    // custom gun PNG + texture sheet crop
    await page.evaluate(() => { const ed = window.__ed; ed.sideTab = 'guns'; ed.refresh(); });
    await sleep(200);
    check('guns tab: Upload gun PNG and Add a new custom gun are present', !!(await page.$('#ed-upload-gun')) && !!(await page.$('#ed-new-gun')));
    const gunRound = await page.evaluate(() => {
      const ed = window.__ed, m = ed.model;
      m.push();
      const id = m.addCustomGun('Smoke iron');
      m.setGunSprite(id, 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==');
      ed._gid = id; ed.refresh();
      const json = JSON.parse(m.toJSON());
      return { id, hasSprite: !!(json.guns && json.guns[id] && json.guns[id].sprite), preview: !!document.getElementById('ed-gun-preview') };
    });
    check('guns: custom gun with PNG exports on the map', gunRound.hasSprite && gunRound.preview, gunRound.id);
    await page.evaluate(() => {
      const ed = window.__ed, m = ed.model;
      const c = document.createElement('canvas'); c.width = 128; c.height = 64;
      const x = c.getContext('2d'); x.fillStyle = '#385'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#853'; x.fillRect(64, 0, 64, 64);
      const src = c.toDataURL('image/png');
      m.push();
      const id = m.nextTexId();
      m.addTexture({ id, name: 'Smoke sheet', src, sx: 0, sy: 0, sw: 128, sh: 64 });
      ed.openCrop(src, 'Smoke sheet', id);
    });
    await page.waitForSelector('#ed-crop-canvas', { timeout: 8000 });
    await page.evaluate(() => { window.__ed.crop.tile = 64; window.__ed.refresh(); });
    await sleep(200);
    check('textures: crop picker shows grid slice controls', !!(await page.$('#ed-slice-grid')) && !!(await page.$('#ed-crop-canvas')));
    await clickText(page, 'Slice into tiles', '#ed-side');
    const sliced = await page.evaluate(() => window.__ed.model.textures().filter(t => /^Smoke sheet /.test(t.name)).length);
    check('textures: grid slice adds tiles from the sheet', sliced === 2, String(sliced));
    // exports
    await page.evaluate(() => [...document.querySelectorAll('.ed-tabs button')].find(b => b.textContent === 'Map')?.click()); await sleep(150); // export lives on the Map tab
    await page.click('#ed-export'); await clickText(page, 'Download colour template'); await clickText(page, "Download this floor's collision PNG");
    for (let i = 0; i < 40 && readdirSync(DL).filter(f => !f.endsWith('.crdownload')).length < 3; i++) await sleep(150);
    const files = readdirSync(DL); const jf = files.find(f => f.endsWith('.json'));
    let exported = null; try { exported = JSON.parse(readFileSync(DL + '/' + jf, 'utf8')); } catch {}
    check('export: .json downloads in the groanyard-map format', exported && exported.format === 'groanyard-map' && exported.floors.length === 2, files.join(', '));
    check('export: template and collision PNGs download', files.some(f => f.includes('template') && f.endsWith('.png')) && files.some(f => f.includes('collision') && f.endsWith('.png')));
    // the downloaded collision PNG reads back into the same cells
    const before = await page.evaluate(() => Array.from(window.__ed.model.floor().cells).join(''));
    const cf = files.find(f => f.includes('collision'));
    // autosave survives a reload (IndexedDB)
    await sleep(1500);
    await page.goto(URL0 + '?editor', { waitUntil: 'load' });
    await page.waitForFunction('window.__ed && window.__ed.model.map.floors.length === 2', { timeout: 10000 }).catch(() => {});
    s = await st(page);
    check('autosave: the map is back after reloading the page', s.floors === 2 && s.objs.includes('gun') && s.bg, `floors ${s.floors}, objects ${s.objs.length}`);
    // import JSON into a fresh map, then re-import the collision PNG
    await page.evaluate(() => { window.__ed.attach(new window.__ed.model.constructor()); window.__ed.sideTab = 'map'; window.__ed.refresh(); });
    const ji = await page.$('#ed-in-json'); await ji.uploadFile(DL + '/' + jf);
    await page.waitForFunction('window.__ed.model.map.floors.length === 2', { timeout: 10000 }).catch(() => {});
    s = await st(page);
    check('import: the exported .json loads back', s.floors === 2 && s.stairs === 2 && s.win === 3, `floors ${s.floors}, stairs ${s.stairs}`);
    const ci = await page.$('#ed-in-col'); await ci.uploadFile(DL + '/' + cf); await sleep(500);
    const after = await page.evaluate(() => Array.from(window.__ed.model.floor().cells).join(''));
    check('import: the downloaded collision PNG reads back identically', after === before);
    // play-test and back
    await page.click('#ed-play');
    await page.waitForFunction('window.__gy && window.__gy.sim().world.tick > 30', { timeout: 20000 });
    const pt = await page.evaluate(() => ({ cols: window.__gy.sim().level.floors[0].cols, stairs: window.__gy.sim().level.stairs.length, edit: !document.getElementById('h-edit').classList.contains('hidden') }));
    check('play-test: the game runs the edited map', pt.cols === 24 && pt.stairs === 2, `cols ${pt.cols}, stairs ${pt.stairs}`);
    check('play-test: Back to editor button shows', pt.edit);
    await sleep(2500); await page.screenshot({ path: 'qa/editor-desktop-playtest.png' });
    await page.click('#h-edit');
    await page.waitForFunction('!document.getElementById("editor").classList.contains("hidden")', { timeout: 5000 });
    s = await st(page);
    check('play-test: Back to editor returns with the map intact', s.floors === 2 && s.objs.includes('gun'));
    check('desktop editor: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
    await page.close();

    // ---------- phone portrait: touch tap, pinch zoom ----------
    for (const [name, vw, vh] of [['portrait', 390, 844], ['landscape', 844, 390]]) {
      const ph = await browser.newPage(), perr = [];
      ph.on('pageerror', e => perr.push(String(e)));
      await ph.setViewport({ width: vw, height: vh, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
      await ph.goto(URL0 + '?editor', { waitUntil: 'load' });
      await ph.waitForFunction('window.__ed && window.__ed.model.map.floors.length === 2', { timeout: 15000 }).catch(() => {});
      await sleep(400);
      const c = await cellXY(ph, 12, 8), z0p = (await st(ph)).z;
      const cdp2 = await ph.createCDPSession();
      const tp = (pts) => pts.map((q, i) => ({ x: q[0], y: q[1], id: i + 1 }));
      await cdp2.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp([[c.x - 30, c.y], [c.x + 30, c.y]]) });
      for (let i = 1; i <= 8; i++) await cdp2.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: tp([[c.x - 30 - i * 10, c.y], [c.x + 30 + i * 10, c.y]]) });
      await cdp2.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      const z1p = (await st(ph)).z;
      check(`phone ${name}: pinch zooms in`, z1p > z0p * 1.5, `${z0p.toFixed(2)} -> ${z1p.toFixed(2)}`);
      await ph.evaluate(() => window.__ed.fit()); await sleep(350); // taps within 250 ms of a pinch are ignored on purpose (Y)
      // tap-select a window with a finger
      const wpos = await cellXY(ph, 2, 7); await ph.touchscreen.tap(wpos.x, wpos.y); await sleep(150);
      const sel = (await st(ph)).sel;
      check(`phone ${name}: tap selects`, sel && sel.kind === 'window', JSON.stringify(sel));
      await sleep(200); await ph.screenshot({ path: `qa/editor-phone-${name}.png` });
      check(`phone ${name}: no page errors`, perr.length === 0, perr.slice(0, 2).join(' | '));
      await ph.close();
    }
    // game HUD in portrait (touch controls laid out for thumbs)
    const gp = await browser.newPage();
    await gp.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await gp.goto(URL0, { waitUntil: 'load' }); await gp.waitForFunction('window.__gyReady === true', { timeout: 20000 });
    await gp.screenshot({ path: 'qa/phone-portrait-title.png' });
    await gp.evaluate(() => window.__gyStart('farm', 31)); await gp.waitForFunction('window.__gy && window.__gy.sim().world.tick > 30', { timeout: 20000 });
    await sleep(3000);
    // current layout (Phase B): a USE/R/NADE triangle over an arc of small buttons; sticks float wherever a thumb lands
    const btnCheck = () => {
      const all = [...document.querySelectorAll('#touch-actions .tbtn')].filter(e => e.offsetParent).map(e => e.getBoundingClientRect());
      let bad = 0;
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const a = all[i], b = all[j], d = Math.hypot((a.left + a.right) / 2 - (b.left + b.right) / 2, (a.top + a.bottom) / 2 - (b.top + b.bottom) / 2);
        if (d < Math.min(a.width + b.width, a.height + b.height) / 2 * 0.9) bad++; // round buttons: compare centres, not boxes
      }
      const inView = all.every(a => a.right <= innerWidth + 1 && a.bottom <= innerHeight + 1 && a.left >= -1 && a.top >= -1);
      return { n: all.length, bad, inView };
    };
    const overlap = await gp.evaluate(btnCheck);
    check('phone portrait game: the action buttons do not overlap each other and stay on screen', overlap.n >= 7 && overlap.bad === 0 && overlap.inView, JSON.stringify(overlap));
    await gp.screenshot({ path: 'qa/phone-portrait-play.png' });
    await gp.screenshot({ path: 'qa/phone-portrait-controls.png' });
    await gp.close();
    const gl = await browser.newPage();
    await gl.setViewport({ width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await gl.goto(URL0, { waitUntil: 'load' }); await gl.waitForFunction('window.__gyReady === true', { timeout: 20000 });
    await gl.evaluate(() => window.__gyStart('farm', 31)); await gl.waitForFunction('window.__gy && window.__gy.sim().world.tick > 30', { timeout: 20000 });
    await sleep(1500);
    const lo = await gl.evaluate(btnCheck);
    check('phone landscape game: the action buttons do not overlap each other and stay on screen', lo.n >= 7 && lo.bad === 0 && lo.inView, JSON.stringify(lo));
    await gl.screenshot({ path: 'qa/phone-landscape-controls.png' });
    await gl.close();
  } finally { await browser.close(); stopServer(); }
}
run().then(() => { console.log(results.join('\n')); console.log(failed ? '\nEDITOR SMOKE: FAIL' : '\nEDITOR SMOKE: ALL PASS'); process.exit(failed ? 1 : 0); })
  .catch(e => { console.error(results.join('\n')); console.error(e); stopServer(); process.exit(1); });
