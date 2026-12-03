/* WALKIE push-to-talk controls: the hold-to-talk button in the touch arc, hold V on a keyboard,
   the mute-others setting, the talking icon lookups, and the "mic blocked" message. */
import { currentVoice, voiceHooks } from './online';

const $ = (id: string) => document.getElementById(id);
let toastT: any = 0;
export function voiceToast(msg: string) {
  const el = $('h-voice'); if (!el) return;
  el.textContent = msg; el.classList.remove('hidden');
  clearTimeout(toastT); toastT = setTimeout(() => el.classList.add('hidden'), 4500);
}
/** Is this player (by name) talking right now? (team list + name tags) */
export function isTalking(name: string): boolean { return !!currentVoice()?.isTalking(name); }
export let talkVersion = 0;

export function initVoiceUI(opts: { muted(): boolean; setMuted(m: boolean): void }) {
  voiceHooks.changed = () => { talkVersion++; const b = $('t-walkie'); const v = currentVoice(); if (b) b.classList.toggle('down', v?.ptt.state === 'talking'); };
  voiceHooks.ready = v => { v.setMuted(opts.muted()); v.ptt.onMessage = m => voiceToast(m); };
  const press = () => { const v = currentVoice(); if (!v) return; v.ptt.press(); };
  const release = () => { currentVoice()?.ptt.release(); };
  const b = $('t-walkie');
  if (b) {
    const active = new Set<number>();
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { /* ok */ } active.add(e.pointerId); press(); });
    const up = (e: PointerEvent) => { if (!active.delete(e.pointerId)) return; if (!active.size) release(); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('lostpointercapture', up);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  addEventListener('keydown', e => {
    const t = e.target as HTMLElement | null; if (t && /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return;
    if (e.key.toLowerCase() === 'v' && !e.repeat) press();
  });
  addEventListener('keyup', e => { if (e.key.toLowerCase() === 'v') release(); });
  addEventListener('blur', release);
  document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  const mb = $('t-voicemute');
  const sync = () => { if (mb) mb.textContent = 'Voice chat: ' + (opts.muted() ? 'muted' : 'on'); };
  if (mb) mb.onclick = () => { opts.setMuted(!opts.muted()); currentVoice()?.setMuted(opts.muted()); sync(); };
  sync();
}
