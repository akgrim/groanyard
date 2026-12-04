/* Launch splash (Dec 3, Artur): full-screen art with a slow zoom, title, version, credits and notices, "Tap to start".
   Portrait (or any screen taller than wide) uses the 9:16 art, landscape the 16:9 art; CSS media queries switch it live
   on rotation. The tap dismisses it and the old boot splash / title room flow carries on underneath. */
import { APP_VERSION, CREDIT, COPYRIGHT, DISCLAIMER, CONTENT_NOTE, PRIVACY } from './legal';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function showSplash(onDone?: () => void) {
  const q = location.search;
  // automated test browsers skip it (they drive the menus directly) unless ?splash asks for it
  if (/[?&](nosplash|editor)/.test(q) || (navigator.webdriver && !/[?&]splash/.test(q))) { onDone?.(); return; }
  const el = document.createElement('div');
  el.id = 'splash'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Call of Booty: Z0MB135!');
  el.innerHTML = `<div class="sp-art"></div><div class="sp-shade"></div>
    <div class="sp-top"><h1 class="sp-title">Call of Booty: Z0MB135!</h1><div class="sp-ver">v${esc(APP_VERSION)}</div></div>
    <div class="sp-bottom">
      <div class="sp-tap">Tap to start</div>
      <div class="sp-credit">${esc(CREDIT)}</div>
      <div class="sp-copy">${esc(COPYRIGHT)} · ${esc(CONTENT_NOTE)}</div>
      <div class="sp-fine">${esc(DISCLAIMER)}</div>
      <div class="sp-fine">${esc(PRIVACY)}</div>
    </div>`;
  // image URLs resolved against the page (works from any folder on the static host)
  const abs = (f: string) => `url("${new URL('img/' + f, document.baseURI).href}")`;
  el.style.setProperty('--sp-land', abs('splash_shadow_gunslinger.jpg'));
  el.style.setProperty('--sp-port', abs('splash_shadow_gunslinger_vertical.jpg'));
  document.body.appendChild(el);
  let gone = false;
  const done = (e?: Event) => {
    if (gone) return; gone = true;
    e?.preventDefault?.();
    removeEventListener('keydown', key); cancelAnimationFrame(raf);
    el.classList.add('sp-out');
    setTimeout(() => el.remove(), 450);
    onDone?.();
  };
  const key = (e: KeyboardEvent) => { if (!e.repeat) done(e); };
  el.addEventListener('pointerup', done);
  addEventListener('keydown', key);
  // a controller's A / Start also dismisses it
  let raf = 0;
  const pad = () => {
    for (const g of navigator.getGamepads?.() || []) if (g && g.buttons.some(b => b.pressed)) return done();
    raf = requestAnimationFrame(pad);
  };
  raf = requestAnimationFrame(pad);
  (window as any).__gySplash = { el, dismiss: () => done() };
}
