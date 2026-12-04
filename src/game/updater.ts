/* Self-updating installed app. Every launch (and every return to the app) asks the server for a newer sw.js
   (registration.update(), sw.js is never HTTP-cached thanks to updateViaCache: 'none'). The new worker calls
   skipWaiting() + clients.claim(), which fires `controllerchange` here. Then:
   - on the title screen / not in a round: show "Updating..." and reload once;
   - during a live game: show a short note and reload the next time the title screen opens. */
let pending = false, reloading = false;
let liveGame: () => boolean = () => false;

function note(text: string, ms = 0) {
  let el = document.getElementById('gy-update');
  if (!el) {
    el = document.createElement('div'); el.id = 'gy-update';
    el.style.cssText = 'position:fixed;left:50%;top:max(10px,env(safe-area-inset-top));transform:translateX(-50%);z-index:100000;padding:6px 14px;border-radius:14px;background:rgba(10,30,20,.92);color:#c8f5c8;border:1px solid rgba(140,255,170,.6);font:600 13px system-ui,sans-serif;pointer-events:none';
    document.body.appendChild(el);
  }
  el.textContent = text; el.style.display = 'block';
  if (ms) setTimeout(() => { if (el) el.style.display = 'none'; }, ms);
}
function reloadNow() {
  if (reloading) return; reloading = true;
  note('Updating...');
  setTimeout(() => location.reload(), 350);
}
/** Call whenever the title screen is shown: applies an update that arrived mid-game. */
export function atMenu() { if (pending) reloadNow(); }
export function updatePending() { return pending; }

export function initUpdater(isLive: () => boolean) {
  liveGame = isLive;
  if (!('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  let current = sw.controller; // the very first install also fires controllerchange (null -> worker): no reload for that
  sw.addEventListener('controllerchange', () => {
    const prev = current; current = sw.controller;
    if (!prev) return;
    if (liveGame()) { pending = true; note('Update ready: it installs when you go back to the menu', 5000); }
    else reloadNow();
  });
  addEventListener('load', () => {
    sw.register('./sw.js', { scope: './', updateViaCache: 'none' }).then(reg => {
      const check = () => reg.update().catch(() => { /* offline: keep playing the cached build */ });
      check();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    }).catch(() => { /* offline mode is optional */ });
  });
}
