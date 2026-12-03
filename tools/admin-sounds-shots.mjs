// Admin profile + Sound settings tab QA (phone). Run after `npx vite build`: node tools/admin-sounds-shots.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
const PORT = 4194, URL0 = `http://127.0.0.1:${PORT}/`;
mkdirSync('qa', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
process.on('exit', () => { try { process.kill(-server.pid); } catch {} });
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 })).newPage();
const errs = []; page.on('pageerror', e => errs.push(String(e)));
await page.goto(URL0); await page.waitForFunction('window.__gyReady === true'); await sleep(800);
const hiddenBtn = () => page.evaluate(() => document.getElementById('t-soundadmin').classList.contains('hidden'));
ok(await hiddenBtn(), 'guest: no Sound settings button');
const signIn = async pin => { await page.evaluate(() => document.getElementById('m-account').click()); await page.fill('#ac-name', 'Admin'); await page.fill('#ac-pin', pin); await page.evaluate(() => document.getElementById('ac-signin').click()); await sleep(1500); };
await signIn('1111');
ok(await hiddenBtn(), 'wrong PIN: still no Sound settings button ' + await page.textContent('#ac-msg'));
await signIn('7315');
ok(!(await hiddenBtn()), 'Admin + 7315: Sound settings button appears');
await page.evaluate(() => { document.querySelector('#tv-account .tvback, .tvback')?.click(); document.getElementById('m-settings').click(); }); await sleep(300);
await page.screenshot({ path: 'qa/settings-admin-phone.png' });
await page.evaluate(() => document.getElementById('t-soundadmin').click()); await sleep(600);
for (const [t, name] of [['sfx', 'general'], ['groans', 'groans'], ['music', 'music'], ['guns', 'guns']]) {
  await page.evaluate(t => window.__gySoundAdmin.setTab(t), t); await sleep(250);
  const n = await page.evaluate(() => document.querySelectorAll('#sa-list .sa-slot').length);
  ok(n > 3, `tab ${name}: ${n} slots`);
  await page.screenshot({ path: `qa/sound-admin-${name}-phone.png` });
}
// upload a tiny generated wav into the walker groan slot, see it listed, then reset
const up = await page.evaluate(async () => {
  const sr = 8000, n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b); const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(i / 4) * 8000, true);
  window.__gySoundAdmin.setTab('groans');
  await window.__gySoundAdmin.addFiles('zombie_groan_walker', [new File([b], 'my groan.wav', { type: 'audio/wav' })]);
  await new Promise(r => setTimeout(r, 300));
  const bad = await window.__gySoundAdmin.addFiles('zombie_groan_walker', [new File([b], 'x.flac', { type: 'audio/flac' })]);
  return { files: [...document.querySelectorAll('[data-slot=zombie_groan_walker] .sa-file span')].map(e => e.textContent), msg: document.getElementById('sa-msg').textContent };
});
const junk = await page.evaluate(async () => { await window.__gySoundAdmin.addFiles('zombie_groan_walker', [new File([new Uint8Array(500)], 'broken.wav', { type: 'audio/wav' })]); return document.getElementById('sa-msg').textContent; });
ok(/cannot decode/.test(junk), 'an undecodable file is refused with a message: ' + junk);
ok(up.files.length === 1 && /zombie_groan_walker_01\.wav/.test(up.files[0]), 'upload is stored and renamed to slot_nn ' + JSON.stringify(up));
await page.screenshot({ path: 'qa/sound-admin-upload-phone.png' });
const left = await page.evaluate(async () => { document.querySelector('[data-slot=zombie_groan_walker] [data-act=reset]').click(); await new Promise(r => setTimeout(r, 500)); return document.querySelectorAll('[data-slot=zombie_groan_walker] .sa-file').length; });
ok(left === 0, 'reset to default removes the uploads');
const all = await page.evaluate(async () => {
  window.__gyNoConfirm = true;
  const sr = 8000, n = 800, b = new ArrayBuffer(44 + n * 2), v = new DataView(b); const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin(i / 4) * 8000, true);
  window.__gySoundAdmin.setTab('guns');
  await window.__gySoundAdmin.addFiles('gunclass_pistol_fire', [new File([b], 'pew.wav', { type: 'audio/wav' })]);
  await window.__gySoundAdmin.setToAll('gunclass_pistol_fire'); await new Promise(r => setTimeout(r, 400));
  const got = document.querySelectorAll('[data-slot=gun_m1911_fire] .sa-file').length, src = document.querySelector('[data-slot=gun_m14_fire] .sa-src')?.textContent;
  return { got, src };
});
ok(all.got === 1 && /built-in/.test(all.src || ''), 'class "Set to all" fills its guns; other classes keep their built-in ' + JSON.stringify(all));
await page.screenshot({ path: 'qa/sound-admin-guns-classdefault-phone.png' });
await page.evaluate(async () => { window.confirm = () => true; document.getElementById('sa-resetall').click(); await new Promise(r => setTimeout(r, 500)); });
await page.evaluate(() => { document.getElementById('sa-close').click(); document.querySelector('#tv-settings .tvback').click(); document.getElementById('m-account').click(); document.getElementById('ac-signout').click(); }); await sleep(300);
ok(await hiddenBtn(), 'signed out: button hidden again');
ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
await browser.close();
console.log(fails.length ? `ADMIN SOUNDS: ${fails.length} FAILED` : 'ADMIN SOUNDS: ALL PASS'); process.exit(fails.length ? 1 : 0);
