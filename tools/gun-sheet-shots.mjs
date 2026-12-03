// Renders every gun (normal + Pack-a-Punch, with the held-hands version) to qa/gun-sheet.png. node tools/gun-sheet-shots.mjs
import { chromium } from 'playwright-core';
import { build } from 'vite';
import { readFileSync, mkdirSync } from 'node:fs';
mkdirSync('qa', { recursive: true });
const res = await build({ configFile: false, logLevel: 'silent', build: { write: false, lib: { entry: 'src/game/gunSheet.ts', name: 'GS', formats: ['iife'], fileName: 'gs' } } });
const js = (Array.isArray(res) ? res[0] : res).output[0].code;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: 1180, height: 1400 }, deviceScaleFactor: 2 });
await page.setContent('<body style="margin:0;background:#1c1f22;color:#cfd6da;font:11px sans-serif"></body>');
await page.addScriptTag({ content: js + ';window.GS = GS;' });
await page.evaluate(([only, w]) => { if (only) window.__only = only; if (w) window.__w = w;
  const ids = (window.__only || Object.keys(GS.GUN_SPECS)), cell = document.createElement('div'); cell.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:6px;padding:8px';
  for (const id of ids) {
    const spec = GS.GUN_SPECS[id], g = GS.gunGeom(spec), row = document.createElement('div'); row.style.cssText = 'background:#101214;padding:4px;border:1px solid #333';
    row.innerHTML = `<div>${id} <span style="color:#889">(${spec.cls})</span></div>`;
    for (const [pap, hands] of [[false, false], [true, false], [false, true]]) {
      const c = GS.gunCanvas(id, spec.cls, pap, hands), v = document.createElement('canvas'); v.width = 128; v.height = 40; v.style.cssText = 'width:' + (window.__w || 112) + 'px;height:' + ((window.__w || 112) * 40 / 128) + 'px;margin-right:2px;background:#1a1d20';
      const x = v.getContext('2d'); x.drawImage(c, 0, 0);
      if (hands) { x.fillStyle = '#ff3030'; x.fillRect(g.mx - 1, g.my - 1, 3, 3); x.fillStyle = '#30ff60'; x.fillRect(g.gx - 1, g.gy - 1, 3, 3); }
      row.appendChild(v);
    }
    cell.appendChild(row);
  }
  document.body.appendChild(cell);
}, [process.env.ONLY ? process.env.ONLY.split(',') : null, +process.env.W || 0]);
await page.screenshot({ path: process.env.OUT || 'qa/gun-sheet.png', fullPage: true });
await browser.close(); console.log('wrote', process.env.OUT || 'qa/gun-sheet.png');
