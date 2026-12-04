/* Offline support. The first visit caches the game shell; every file the game loads after that
   is cached as it is fetched, so single player works with no connection. Bump VERSION to refresh. */
const VERSION = 'groanyard-v31';
const SHELL = ['./', './index.html', './manifest.webmanifest', './assets/manifest.json', './icons/icon-192.png', './icons/icon-512.png', './img/splash_shadow_gunslinger.jpg', './img/splash_shadow_gunslinger_vertical.jpg',
  './audio/sfx/zombie_barrier_tear_01.m4a', './audio/sfx/zombie_barrier_tear_02.m4a',
  './audio/sfx/gun_fire_default_01.m4a', './audio/sfx/gun_reload_default_01.m4a', './audio/music/music_round_start_01.m4a'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const fresh = req.mode === 'navigate' || req.url.endsWith('/assets/manifest.json') || req.url.includes('leaderboard-config.json') || req.url.includes('shared-sounds-config.json');
  e.respondWith(caches.open(VERSION).then(async cache => {
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then(res => { if (res && res.ok) cache.put(req, res.clone()); return res; }).catch(() => hit || cache.match('./index.html'));
    return fresh ? net.then(r => r || hit) : (hit || net);
  }));
});
