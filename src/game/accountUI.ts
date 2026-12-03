/* Sign-in panel (username + PIN, random name, guest) and the High scores panel on the menu TV. */
import { BUILTIN_MAPS } from '../sim';
import { defaultKV } from '../account/store';
import { Accounts, RemoteAccounts, UserRec, isAdminUser } from '../account/accounts';
import { initSoundAdmin } from './soundAdmin';
import { randomName, guestName } from '../account/names';
import { Leaderboard, LocalBoard, RemoteBoard, ScoreEntry, SortKey } from '../account/leaderboard';
import { onPanel, showPanel } from './menu';

const $ = (id: string) => document.getElementById(id)!;
const kv = defaultKV();
let accounts = new Accounts(kv);
export let board = new Leaderboard(new LocalBoard(kv));
interface Session { name: string; key: string; hash: string }
let user: Session | null = null;

function load<T>(k: string): T | null { try { const s = localStorage.getItem(k); return s ? JSON.parse(s) : null; } catch { return null; } }
function save(k: string, v: unknown) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } }

export function guest(): string {
  let g = load<string>('gy_guest');
  if (!g) { g = guestName(); save('gy_guest', g); }
  return g;
}
export const currentName = () => (user ? user.name : guest());
export const isGuest = () => !user;
export const isAdmin = () => isAdminUser(user);
let syncAdmin: () => void = () => {};

function remoteAccounts(base: string): RemoteAccounts {
  return {
    saltFor: async key => { const r = await fetch(`${base}/accounts/${encodeURIComponent(key)}`); if (r.status === 404) return null; if (!r.ok) throw new Error('remote'); return (await r.json()).salt || null; },
    claim: async rec => { const r = await fetch(`${base}/accounts`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rec) }); return r.ok ? 'ok' : r.status === 409 ? 'taken' : r.status === 403 ? 'wrong' : Promise.reject(new Error('remote')); }
  };
}

/** A shared online board is optional: set "url" in public/leaderboard-config.json (LEADERBOARD_SETUP.md). */
async function loadConfig() {
  try {
    const c = await (await fetch('./leaderboard-config.json', { cache: 'no-store' })).json();
    const url = typeof c?.url === 'string' ? c.url.trim().replace(/\/+$/, '') : '';
    if (/^https:\/\//.test(url)) {
      accounts = new Accounts(kv, remoteAccounts(url));
      board = new Leaderboard(new LocalBoard(kv), new RemoteBoard(url));
    }
  } catch { /* no config: this device only */ }
}

function syncWho() {
  $('acct-name').textContent = user ? user.name : guest() + ' (guest)';
  $('m-account').textContent = user ? 'Account' : 'Sign in';
  $('ac-signout').classList.toggle('hidden', !user);
  $('ac-guest').textContent = user ? 'Play as guest instead' : 'Play as guest';
}
function msg(s: string, err = false) { const m = $('ac-msg'); m.textContent = s; m.classList.toggle('err', err); }

async function signIn() {
  const name = ($('ac-name') as HTMLInputElement).value, pinEl = $('ac-pin') as HTMLInputElement, pin = pinEl.value;
  $('ac-signin').setAttribute('disabled', ''); msg('Checking…');
  try {
    const r = await accounts.signIn(name, pin);
    pinEl.value = '';
    if (!r.ok) { msg(r.why, true); return; }
    setUser(r.user);
    msg(r.created ? `Welcome, ${r.user.name}! Your account is saved.` : `Welcome back, ${r.user.name}.`);
    setTimeout(() => showPanel('main'), 900);
  } catch { msg('Sign-in failed on this browser. You can still play as a guest.', true); }
  finally { $('ac-signin').removeAttribute('disabled'); }
}
function setUser(u: UserRec | null) {
  user = u ? { name: u.name, key: u.key, hash: u.hash } : null;
  save('gy_user', user); syncWho(); syncAdmin();
}

async function renderScores() {
  const map = ($('hs-map') as HTMLSelectElement).value, sort = ($('hs-sort') as HTMLSelectElement).value as SortKey;
  const ol = $('hs-list'); ol.textContent = ''; $('hs-note').textContent = 'Loading…';
  const list = await board.top(map, sort, 10).catch(() => [] as ScoreEntry[]);
  for (const e of list) {
    const li = document.createElement('li');
    const n = document.createElement('span'); n.textContent = e.name + (e.players > 1 ? ` ·${e.players}P` : '');
    const v = document.createElement('b'); v.textContent = sort === 'round' ? `R${e.round}` : sort === 'kills' ? `${e.kills} kills` : e.points.toLocaleString();
    li.append(n, v);
    if (user && e.name.toLowerCase() === user.name.toLowerCase()) li.className = 'me';
    ol.appendChild(li);
  }
  $('hs-note').textContent = (list.length ? '' : 'No scores yet. Go set one! ') + (board.lastSource === 'online' ? 'Shared online board.' : 'Scores on this device.');
}

/** Called at game over. Guests keep scores on this device only. */
export async function submitScore(e: Omit<ScoreEntry, 'name' | 'guest' | 'at' | 'proof'>): Promise<string> {
  const entry: ScoreEntry = { ...e, name: currentName(), guest: isGuest(), at: Date.now(), proof: user?.hash };
  try {
    const r = await board.submit(entry);
    if (!r.saved) return '';
    return r.shared ? 'Score saved to the online board.' : isGuest() ? 'Score saved on this device (guest).' : 'Score saved.';
  } catch { return ''; }
}

export function initAccountUI() {
  user = load<Session>('gy_user');
  loadConfig();
  syncWho();
  syncAdmin = initSoundAdmin(isAdmin);
  const sel = $('hs-map') as HTMLSelectElement; sel.textContent = '';
  for (const m of BUILTIN_MAPS) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.make().name; sel.appendChild(o); }
  sel.onchange = renderScores; ($('hs-sort') as HTMLSelectElement).onchange = renderScores;
  onPanel.scores = () => { renderScores(); };
  onPanel.account = () => { ($('ac-name') as HTMLInputElement).value = user ? user.name : ''; msg(user ? `Signed in as ${user.name}.` : 'New here? Pick a name and PIN to make an account.'); syncWho(); };
  $('m-account').onclick = () => showPanel('account');
  $('ac-random').onclick = () => { ($('ac-name') as HTMLInputElement).value = randomName(); msg(''); };
  $('ac-signin').onclick = signIn;
  ($('ac-pin') as HTMLInputElement).onkeydown = e => { if (e.key === 'Enter') signIn(); };
  ($('ac-pin') as HTMLInputElement).oninput = e => { const el = e.target as HTMLInputElement; el.value = el.value.replace(/\D/g, '').slice(0, 6); };
  $('ac-guest').onclick = () => { setUser(null); msg(`Playing as ${guest()}. Scores stay on this device.`); setTimeout(() => showPanel('main'), 700); };
  $('ac-signout').onclick = () => { setUser(null); msg('Signed out.'); };
  (window as any).__gyAccount = { name: currentName, guest: isGuest };
}
