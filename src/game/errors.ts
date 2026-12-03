/* Global error net: log every error (kept in localStorage for bug reports) and, if the game can't
   carry on, show a small overlay that takes you back to the menu instead of a frozen or blank screen. */
export interface ErrEntry { at: string; msg: string; where: string }
const KEY = 'gy_errors';
let onRecover: () => void = () => location.reload();
let shown = false;

export function errorLog(): ErrEntry[] { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } }
function remember(e: ErrEntry) {
  try { const l = errorLog(); l.push(e); localStorage.setItem(KEY, JSON.stringify(l.slice(-30))); } catch { /* storage full or blocked */ }
}
function text(err: unknown) { return err instanceof Error ? `${err.name}: ${err.message}` : String(err); }

export function report(err: unknown, level: 'frame' | 'fatal' | 'async' = 'fatal') {
  const msg = text(err);
  const where = err instanceof Error && err.stack ? err.stack.split('\n').slice(1, 3).join(' | ').trim() : '';
  remember({ at: new Date().toISOString(), msg, where });
  console.error('[groanyard]', msg, err);
  if (level === 'fatal') showOverlay(msg);
}

function showOverlay(msg: string) {
  if (shown) return; shown = true;
  let el = document.getElementById('err-overlay');
  if (!el) {
    el = document.createElement('div'); el.id = 'err-overlay';
    el.innerHTML = `<div class="err-box"><h2>Something broke</h2><p>The game hit an error and stopped this run. It has been logged.</p><pre></pre><button id="err-menu">Back to menu</button> <button id="err-reload">Reload</button></div>`;
    document.body.appendChild(el);
    el.querySelector('#err-menu')!.addEventListener('click', () => { hide(); try { onRecover(); } catch { location.reload(); } });
    el.querySelector('#err-reload')!.addEventListener('click', () => location.reload());
  }
  el.querySelector('pre')!.textContent = msg.slice(0, 300);
  el.classList.remove('hidden');
}
export function hide() { shown = false; document.getElementById('err-overlay')?.classList.add('hidden'); }

export function installErrorNet(recover: () => void) {
  onRecover = recover;
  // one stray error is logged and the game carries on; a burst of them means the run is wrecked
  let recent: number[] = [];
  addEventListener('error', e => {
    if (!(e.error || e.message)) return; // resource load errors: the art loader already falls back
    const now = Date.now(); recent = recent.filter(t => now - t < 5000); recent.push(now);
    report(e.error || e.message, recent.length >= 3 ? 'fatal' : 'frame');
  });
  addEventListener('unhandledrejection', e => report(e.reason, 'async'));
  (window as any).__gyReportError = report;
  (window as any).__gyErrors = errorLog;
}
