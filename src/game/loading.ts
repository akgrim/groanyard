/* Loading screen shown while a game or a map is being built (floor art, collision, nav, sprites).
   Shown at once, painted before the heavy synchronous work starts, hidden after the game's first frame. */
const TIPS = [
  'Knife hits to kill go up by one every round.',
  'Turn the power on: rooms light up and the perks wake.',
  'Double-tap R to switch AUTO fire on or off.',
  'Rebuild windows between rounds for easy points.',
  'Your starting pistol shoots through a whole line of zombies.',
  'Pause, then Save and Quit to pick the game up later.'
];
let shownAt = 0, tipI = Math.floor(Math.random() * TIPS.length);
function el(): HTMLElement {
  let d = document.getElementById('loading');
  if (!d) {
    d = document.createElement('div'); d.id = 'loading'; d.className = 'hidden'; d.setAttribute('role', 'status'); d.setAttribute('aria-live', 'polite');
    d.innerHTML = '<div class="ld-box"><div class="ld-spin"></div><div class="ld-title">Loading</div><div class="ld-map"></div><div class="ld-bar"><i></i></div><div class="ld-tip"></div></div>';
    document.body.appendChild(d);
  }
  return d;
}
/** Show the loading screen and wait until the browser has painted it. */
export async function showLoading(what: string, sub = '') {
  const d = el();
  (d.querySelector('.ld-map') as HTMLElement).textContent = what + (sub ? ' · ' + sub : '');
  (d.querySelector('.ld-tip') as HTMLElement).textContent = 'Tip: ' + TIPS[tipI++ % TIPS.length];
  loadingStep(0.1);
  d.classList.remove('hidden'); shownAt = performance.now();
  await new Promise<void>(r => requestAnimationFrame(() => setTimeout(r, 0)));
}
export function loadingStep(frac: number) { const i = document.querySelector('#loading .ld-bar i') as HTMLElement | null; if (i) i.style.width = Math.round(Math.max(0, Math.min(1, frac)) * 100) + '%'; }
export function loadingVisible() { const d = document.getElementById('loading'); return !!d && !d.classList.contains('hidden'); }
/** Hide after two painted frames (the game has drawn), and never flash for less than 250 ms. */
export function hideLoading() {
  const d = document.getElementById('loading'); if (!d || d.classList.contains('hidden')) return;
  loadingStep(1);
  const wait = Math.max(0, 250 - (performance.now() - shownAt));
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => d.classList.add('hidden'), wait)));
}
