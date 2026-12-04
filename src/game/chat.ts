/* M + L (Dec 4): global chat on the TV and the "players online now" badge, both from one $0 hub
   (src/net/hub.ts). Limits are in ONLINE-LIMITS.md. */
import { CHAT_MAX } from '../net/chatfilter';
import type { ChatMsg } from '../net/hubcore';
import type { Hub } from '../net/hub';
import { onPanel } from './menu';

const $ = (id: string) => document.getElementById(id) as HTMLElement;
let hub: Hub | null = null, count = 0, myName = () => 'Player';
const MENU_SCREENS = ['scr-title', 'scr-how', 'scr-pause', 'scr-over'];

function line(m: ChatMsg | null, sys?: string) {
  const ol = $('chat-log'), li = document.createElement('li');
  if (m) {
    const b = document.createElement('b'); b.textContent = m.n + ': ';
    const t = new Date(m.at); li.title = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    li.append(b, document.createTextNode(m.x)); if (m.n === myName()) li.className = 'me';
  } else { li.textContent = sys || ''; li.className = 'sys'; }
  const stick = ol.scrollTop + ol.clientHeight >= ol.scrollHeight - 8;
  ol.appendChild(li); while (ol.children.length > 60) ol.firstChild!.remove();
  if (stick) ol.scrollTop = ol.scrollHeight;
}
function status(s: string) { $('chat-status').textContent = s; }
function badge() {
  const el = $('online-now'), show = MENU_SCREENS.some(id => !$(id).classList.contains('hidden'));
  el.classList.toggle('hidden', !show || !hub || hub.role === 'connecting' && !count);
  el.classList.toggle('off', !hub || hub.role === 'off');
  $('online-n').textContent = String(Math.max(1, count));
  $('chat-who').textContent = !hub ? '' : hub.role === 'connecting' ? 'Connecting…' : hub.role === 'off' ? 'Chat is full or offline right now.' : `${Math.max(1, count)} online · be kind · last 30 messages`;
}

export async function initChat(name: () => string) {
  myName = name;
  const input = $('chat-input') as HTMLInputElement; input.maxLength = CHAT_MAX;
  // typing must not drive the menu room / game keys
  for (const ev of ['keydown', 'keyup', 'keypress']) input.addEventListener(ev, e => e.stopPropagation());
  ($('chat-form') as HTMLFormElement).onsubmit = e => {
    e.preventDefault(); if (!hub) return;
    const why = hub.say(input.value);
    if (why) status(why); else { input.value = ''; status(''); }
  };
  onPanel.chat = () => { hub?.rename(); badge(); const ol = $('chat-log'); ol.scrollTop = ol.scrollHeight; };
  setInterval(badge, 1000);
  const { Hub } = await import('../net/hub');
  hub = new Hub(name, {
    hist: ms => { $('chat-log').textContent = ''; if (!ms.length) line(null, 'No messages yet. Say hi.'); for (const m of ms) line(m); },
    msg: m => line(m),
    count: n => { count = n; badge(); },
    state: () => badge()
  });
  hub.start();
  (window as any).__gyChat = { hub: () => hub, count: () => count };
}
