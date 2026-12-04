/* M + L (Dec 4): global chat on the TV and the "players online now" badge, both from one $0 hub
   (src/net/hub.ts). Limits are in ONLINE-LIMITS.md. */
import { CHAT_MAX } from '../net/chatfilter';
import { trimLog, type ChatMsg } from '../net/hubcore';
import type { Hub } from '../net/hub';
import { onPanel } from './menu';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
let hub: Hub | null = null, count = 0, myName = () => 'Player';
const MENU_SCREENS = ['scr-title', 'scr-how', 'scr-pause', 'scr-over'];

// M3: the log (last 100 / 1 MB) is also saved on this device, so it survives a reload
const LOG_KEY = 'gy-chat-log';
let log: ChatMsg[] = [];
function loadLog() { try { const v = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); if (Array.isArray(v)) log = trimLog(v.filter(m => m && typeof m.n === 'string' && typeof m.x === 'string' && typeof m.at === 'number')); } catch { log = []; } }
function saveLog() { try { localStorage.setItem(LOG_KEY, JSON.stringify(log)); } catch { /* storage full: keep in memory */ } }
const same = (a: ChatMsg, b: ChatMsg) => a.at === b.at && a.n === b.n && a.x === b.x;
function li(m: ChatMsg) {
  const el = document.createElement('li'), b = document.createElement('b'); b.textContent = m.n + ': ';
  el.title = new Date(m.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  el.append(b, document.createTextNode(m.x)); if (m.n === myName()) el.className = 'me'; return el;
}
/** redraw every chat list (TV panel + dock) and keep the newest line in view */
function render() {
  for (const ol of Array.from(document.querySelectorAll('.chat-log')) as HTMLElement[]) {
    ol.textContent = '';
    if (!log.length) { const e = document.createElement('li'); e.className = 'sys'; e.textContent = 'No messages yet. Say hi.'; ol.appendChild(e); }
    for (const m of log) ol.appendChild(li(m));
    ol.scrollTop = ol.scrollHeight;
  }
}
function add(ms: ChatMsg[]) { for (const m of ms) if (!log.some(q => same(q, m))) log.push(m); log.sort((a, b) => a.at - b.at); trimLog(log); saveLog(); render(); }
/** M2: tall/portrait title screen = chat docked under the room; landscape uses the TV menu button */
function dock() {
  const tall = innerHeight > innerWidth * 1.3, title = !$('scr-title').classList.contains('hidden');
  $('chat-dock').classList.toggle('hidden', !(tall && title));
}
function status(s: string) { $('chat-status').textContent = s; $('chat-dock-status').textContent = s; }
function badge() {
  const el = $('online-now'), show = MENU_SCREENS.some(id => !$(id).classList.contains('hidden'));
  el.classList.toggle('hidden', !show || !hub || hub.role === 'connecting' && !count);
  el.classList.toggle('off', !hub || hub.role === 'off');
  $('online-n').textContent = String(Math.max(1, count));
  $('chat-who').textContent = !hub ? '' : hub.role === 'connecting' ? 'Connecting…' : hub.role === 'off' ? 'Chat is full or offline right now.' : `${Math.max(1, count)} online · be kind · last 30 messages`;
}

export async function initChat(name: () => string) {
  myName = name;
  loadLog();
  for (const [fid, iid] of [['chat-form', 'chat-input'], ['chat-dock-form', 'chat-dock-input']]) {
    const input = $(iid) as HTMLInputElement; input.maxLength = CHAT_MAX;
    // typing must not drive the menu room / game keys
    for (const ev of ['keydown', 'keyup', 'keypress']) input.addEventListener(ev, e => e.stopPropagation());
    ($(fid) as HTMLFormElement).onsubmit = e => {
      e.preventDefault(); if (!hub) return;
      const why = hub.say(input.value);
      if (why) status(why); else { input.value = ''; status(''); }
    };
  }
  render(); dock(); addEventListener('resize', dock);
  onPanel.chat = () => { hub?.rename(); badge(); render(); };
  setInterval(() => { badge(); dock(); }, 500);
  const { Hub } = await import('../net/hub');
  hub = new Hub(name, {
    hist: ms => add(ms),
    msg: m => add([m]),
    count: n => { count = n; badge(); },
    state: () => badge()
  });
  hub.seed = () => log;
  hub.start();
  (window as any).__gyChat = { hub: () => hub, count: () => count };
}
