// Installed-app self-update: run after `npx vite build`. Serves dist, swaps sw.js VERSION on disk, and checks
// (1) on the title screen the app reloads itself once, (2) in a live round it waits and reloads at the next menu.
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const PORT = 4241, URL0 = `http://127.0.0.1:${PORT}/`, SW = 'dist/sw.js', orig = readFileSync(SW, 'utf8');
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore', detached: true });
const restore = () => { try { writeFileSync(SW, orig); } catch {} try { process.kill(-server.pid); } catch {} };
process.on('exit', restore);
const sleep = ms => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { if ((await fetch(URL0)).ok) break; } catch {} await sleep(250); }
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const fails = []; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails.push(m); };
const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })).newPage();
await page.goto(URL0); await page.waitForFunction('window.__gyReady === true');
await page.waitForFunction('navigator.serviceWorker.controller !== null', null, { timeout: 15000 });
const ver = () => page.evaluate(() => caches.keys().then(k => k.join(',')));
ok(/groanyard-v\d+/.test(await ver()), 'first install cached ' + await ver());
const bump = tag => { writeFileSync(SW, orig.replace(/const VERSION = '[^']+';/, `const VERSION = 'groanyard-${tag}';`)); };
// 1) title screen: update -> one reload
await page.evaluate(() => { window.__marker = 1; });
bump('test1');
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
let reloaded = false;
for (let i = 0; i < 40 && !reloaded; i++) { await sleep(250); reloaded = await page.evaluate(() => window.__marker !== 1).catch(() => false); }
ok(reloaded, 'title screen: new version installed and the app reloaded itself');
await page.waitForFunction('window.__gyReady === true');
ok((await ver()).includes('groanyard-test1'), 'running the new version ' + await ver());
// 2) live round: no reload until the menu
await page.evaluate(() => window.__gyStart('house', 5)); await sleep(2000);
await page.evaluate(() => { window.__marker = 2; });
bump('test2');
await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
await sleep(4000);
ok(await page.evaluate(() => window.__marker === 2), 'live round: no reload mid-game');
ok(await page.evaluate(() => (document.getElementById('gy-update')?.textContent || '').includes('menu')), 'live round: "update ready" note shown');
await page.evaluate(() => document.getElementById('p-quit').click());
let r2 = false;
for (let i = 0; i < 40 && !r2; i++) { await sleep(250); r2 = await page.evaluate(() => window.__marker !== 2).catch(() => false); }
ok(r2, 'back at the menu: the waiting update applied (one reload)');
await browser.close(); restore();
console.log(fails.length ? 'UPDATE: FAIL' : 'UPDATE: ALL PASS'); process.exit(fails.length ? 1 : 0);
