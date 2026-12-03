import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';

const PORT = 4182, URL0 = `http://127.0.0.1:${PORT}/`;
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
const stop = () => { try { process.kill(-server.pid); } catch {} };
process.on('exit', stop);
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitServer() { for (let i = 0; i < 60; i++) { try { const r = await fetch(URL0); if (r.ok) return; } catch {} await sleep(250); } throw new Error('preview server did not start'); }

await waitServer();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.setViewport({ width: 1400, height: 900 });
await page.goto(URL0, { waitUntil: 'load' });
await page.waitForFunction('window.__gyReady === true', { timeout: 20000 });
await page.evaluate(() => window.__gyEditMap('keno'));
await sleep(800);
await page.evaluate(() => { const ed = window.__ed; ed.cam.z = 0.18; ed.cam.x = 40*40; ed.cam.y = 29*40; ed.layer = 'logic'; ed.tool = 'paint'; ed.refresh(); ed.needsDraw = true; });
await sleep(400);
await page.screenshot({ path: 'qa/editor-logic.png' });
await page.evaluate(() => { const ed = window.__ed; ed.layer = 'paint'; ed.tool = 'paint'; ed.sideTab = 'map'; ed.refresh(); ed.needsDraw = true; });
await sleep(400);
await page.screenshot({ path: 'qa/editor-paint.png' });
await page.evaluate(() => { const ed = window.__ed; ed.sideTab = 'tex'; ed.refresh(); });
await sleep(500);
await page.screenshot({ path: 'qa/editor-textures.png' });
await page.evaluate(() => {
  const ed = window.__ed, m = ed.model;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#4a6a3a'; x.fillRect(0, 0, 64, 64);
  x.fillStyle = '#8a5a32'; x.fillRect(64, 0, 64, 64);
  x.fillStyle = '#e8e0c0'; x.font = '16px sans-serif'; x.fillText('A', 24, 40); x.fillText('B', 88, 40);
  const src = c.toDataURL('image/png');
  const id = m.nextTexId();
  m.addTexture({ id, name: 'Demo sheet', src, sx: 0, sy: 0, sw: 128, sh: 64 });
  ed.openCrop(src, 'Demo sheet', id);
});
await page.waitForSelector('#ed-crop-canvas', { timeout: 8000 });
await sleep(400);
await page.screenshot({ path: 'qa/editor-tex-crop.png' });
await page.evaluate(() => { const ed = window.__ed; ed.crop = null; const id = ed.model.addCustomGun('Demo rifle'); ed.model.setGunSprite(id, 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAQCAYAAAB3AH1ZAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='); ed._gid = id; ed.sideTab = 'guns'; ed.refresh(); });
await sleep(400);
await page.screenshot({ path: 'qa/editor-guns.png' });
await page.evaluate(() => { const ed = window.__ed; ed.sideTab = 'box'; ed.refresh(); });
await sleep(300);
await page.screenshot({ path: 'qa/editor-box.png' });
await page.evaluate(() => { const ed = window.__ed; ed.sideTab = 'map'; ed.layer = 'logic'; ed.cam.z = 0.14; ed.refresh(); ed.needsDraw = true; });
await sleep(400);
await page.screenshot({ path: 'qa/keno-overview.png' });
// Close-up of each enemy type beside the player (top-down, facing right)
await page.goto(URL0, { waitUntil: 'load' });
await page.waitForFunction('window.__gyReady === true', { timeout: 20000 });
await page.evaluate(() => window.__gyStart('house', 2026));
await page.waitForFunction('window.__gy && window.__gy.sim().world.tick > 5', { timeout: 20000 });
await page.evaluate(() => {
  const s = window.__gy.sim(), w = s.world, p = w.players[0], sc = window.__gy.scene;
  w.zombies.length = 0; w.power = true; p.inv = 999; p.ang = 0;
  const x0 = p.x, y0 = p.y;
  const row = [
    { type: 'walker', variant: 0, crawl: false },
    { type: 'walker', variant: 1, crawl: false },
    { type: 'walker', variant: 2, crawl: false },
    { type: 'walker', variant: 0, crawl: true },
    { type: 'gremlin', variant: 0, crawl: false },
    { type: 'brute', variant: 0, crawl: false },
    { type: 'skitter', variant: 0, crawl: false }
  ];
  row.forEach((spec, i) => {
    const z = s.spawnZombie(spec.type);
    if (!z) return;
    z.state = 'in'; z.f = p.f; z.x = x0 + 40 + i * 36; z.y = y0; z.ang = 0; z.hp = z.maxhp; z.variant = spec.variant;
    if (spec.crawl) { z.hasLegs = false; z.crawling = true; z.r = 8; }
  });
  const midX = x0 + 40 + 3 * 36, midY = y0;
  sc.camX = midX; sc.camY = midY;
  sc.cameras.main.setZoom(2.2);
  sc.cameras.main.centerOn(midX, midY);
});
await sleep(400);
await page.screenshot({ path: 'qa/enemies-closeup.png' });
console.log('studio shots written');
await browser.close();
stop();
process.exit(0);
