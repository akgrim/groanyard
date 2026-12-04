// Screenshots of the Photoshop-style editor (desktop + phone with the drawer open). Writes qa/ed-ps-*.png.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const CHROME = process.env.CHROME || '/usr/bin/google-chrome', PORT = 4183, URL0 = `http://127.0.0.1:${PORT}/`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errs = [];
async function shot(name, vp, extra) {
  const page = await browser.newPage(); page.on('pageerror', e => errs.push(String(e)));
  await page.setViewport(vp); await page.goto(URL0 + '?editor', { waitUntil: 'load' });
  await page.waitForFunction('window.__ed && !document.getElementById("editor").classList.contains("hidden")', { timeout: 20000 });
  await page.evaluate(() => {
    const ed = window.__ed, m = ed.model; m.push();
    const f = m.floor(); for (let x = 0; x < f.cols; x++) { f.cells[x] = 1; f.cells[(f.rows - 1) * f.cols + x] = 1; }
    m.placeObject('gun', 3, 1); m.placeObject('perk', 6, 1, { perk: 'ironhide', turn: 1 }); m.placeObject('bench', 10, 3); m.placeObject('crate', 14, 3);
    m.placeObject('power', 18, 1); m.placeObject('trap', 4, 6, { kind: 'turret', span: 1 }); m.placeObject('pspawn', 8, 8); m.placeObject('zspawn', 12, 8);
    m.placeObject('tel', 20, 6); m.placeObject('pad', 24, 10); m.placeObject('egg', 16, 12);
    m.placeProp('couch', 9 * 40, 14 * 40, true); m.placeProp('table', 14 * 40, 15 * 40, true); m.turnSel(1);
    m.sel = null; m.changed(true); ed.sideTab = 'swatches'; ed.setActive('machines', false); ed.refresh();
  });
  if (extra) await page.evaluate(extra);
  await sleep(1500); await page.evaluate(() => { window.__ed.refresh(); window.__ed.needsDraw = true; }); await sleep(600);
  await page.screenshot({ path: `qa/ed-ps-${name}.png` }); await page.close();
}
try {
  await shot('desktop', { width: 1366, height: 800 });
  await shot('phone', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }, () => { window.__ed.drawer = true; window.__ed.refresh(); });
  await shot('phone-closed', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'shots ok');
} finally { await browser.close(); process.kill(-server.pid); }
