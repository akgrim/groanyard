/* Admin-only Sound settings: every slot with play / upload, per-file play / replace / delete, reset to default,
   and how often trigger-less sounds play. Uploads live in IndexedDB on this device only. */
import { SOUND_SLOTS, SECTION_TITLES, SoundSection, SoundSlot, uploadProblem, uploadName, MAX_FILES_PER_SLOT } from './soundSlots';
import { allSounds, putSound, deleteSound, clearSlot, clearAllSounds, SoundFile } from './soundStore';
import * as AU from './audio';
import * as SH from './sharedSounds';

const $ = (id: string) => document.getElementById(id)!;
let tab: SoundSection = 'sfx', files: SoundFile[] = [];
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as any)[c]);
const msg = (t: string, err = false) => { const m = $('sa-msg'); m.textContent = t; m.classList.toggle('err', err); };

async function refresh() {
  files = await allSounds(); const bad = await AU.reloadCustomSounds();
  if (bad.length) { // never leave a file that cannot play looking like it works
    for (const id of bad) await deleteSound(id);
    files = await allSounds(); msg(`${bad.length} file(s) could not be decoded on this device and were removed. Try an .m4a (AAC) or .wav.`, true);
  }
  render();
}
function nextN(slot: string) { let n = 1; const used = new Set(files.filter(f => f.slot === slot).map(f => f.name)); while ([...used].some(u => u.startsWith(uploadName(slot, n, '').slice(0, -1)))) n++; return n; }
async function addFiles(slot: SoundSlot, list: FileList | File[], replaceId?: string) {
  for (const file of Array.from(list)) {
    const why = uploadProblem(slot, file.name, file.type, file.size); if (why) { msg(`${file.name}: ${why}`, true); continue; }
    const have = files.filter(f => f.slot === slot.id).length;
    if (!replaceId && have >= MAX_FILES_PER_SLOT) { msg(`A slot holds at most ${MAX_FILES_PER_SLOT} files.`, true); break; }
    const data = await file.arrayBuffer();
    if (!(await AU.canDecode(data))) { msg(`${file.name}: this device cannot decode that file. Try an .m4a (AAC) or .wav.`, true); continue; }
    const ext = (file.name.split('.').pop() || 'm4a').toLowerCase(), old = replaceId ? files.find(f => f.id === replaceId) : null;
    const name = old ? old.name.replace(/\.[a-z0-9]+$/, '.' + ext) : uploadName(slot.id, nextN(slot.id), ext);
    await putSound({ id: old?.id || slot.id + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 7), slot: slot.id, name, orig: file.name, type: file.type, size: file.size, at: Date.now(), data });
    files = await allSounds();
    const shared = await mirror(slot.id);
    msg(`${old ? 'Replaced' : 'Added'} ${name}.${shared}` + (slot.covers ? ' This is a default: it only plays for slots with no sound of their own. Use "Set to all" to apply it to all ' + slot.covers.length + '.' : ' It plays right away, even mid-match.'));
  }
  await refresh();
}
/** When shared sounds are on and the secret is saved, make everyone's copy of this slot match this device's uploads. */
async function mirror(slotId: string): Promise<string> {
  if (!SH.canPublish()) return '';
  const r = await SH.mirrorSlot(slotId, files.filter(f => f.slot === slotId).map(f => ({ name: f.name, data: f.data })));
  return r.ok ? ' ' + r.msg : ' Not shared: ' + r.msg;
}
function pickFile(multiple: boolean, cb: (fl: FileList) => void) {
  const i = document.createElement('input'); i.type = 'file'; i.accept = '.m4a,.mp3,.ogg,.wav,audio/*'; i.multiple = multiple;
  // stays in the page until it answers (iOS drops a detached input before its change event)
  i.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'; document.body.appendChild(i);
  i.onchange = () => { if (i.files && i.files.length) cb(i.files); i.remove(); }; i.addEventListener('cancel', () => i.remove()); i.click();
}
function srcLabel(id: string) {
  const r = AU.resolvedFrom(id);
  if ((r.from === 'upload' || r.from === 'class') && AU.isSharedSlot(r.slot)) return 'shared sound (for everyone)';
  return r.from === 'upload' ? 'your upload' : r.from === 'builtin' ? 'built-in (' + r.ids.join(', ') + ')' : r.from === 'class' ? 'class default upload (' + r.slot + ')' : r.from === 'procedural' ? 'procedural default (' + r.proc + ')' : 'nothing';
}
/** Copy a class / group default's uploads into every slot it covers (their own uploads are replaced). */
async function setToAll(slot: SoundSlot) {
  const src = files.filter(f => f.slot === slot.id); if (!src.length || !slot.covers) return;
  if (typeof confirm === 'function' && !(window as any).__gyNoConfirm && !confirm(`Copy ${src.length} file(s) to ${slot.covers.length} slots? Their current uploads are replaced.`)) return;
  for (const target of slot.covers) {
    await clearSlot(target);
    let n = 1;
    for (const f of src) { const ext = f.name.split('.').pop() || 'm4a'; await putSound({ ...f, id: target + ':' + Date.now() + ':' + n, slot: target, name: uploadName(target, n++, ext), at: Date.now() }); }
  }
  files = await allSounds(); let note = '';
  for (const target of slot.covers) { const n = await mirror(target); if (n.startsWith(' Not shared')) { note = n; break; } else note = n; }
  msg(`Copied to ${slot.covers.length} slots.${note}`); await refresh();
}
function render() {
  const tabs = document.querySelector('#sound-admin .sa-tabs')!;
  tabs.innerHTML = (Object.keys(SECTION_TITLES) as SoundSection[]).map(k => `<button role="tab" data-tab="${k}" class="${k === tab ? 'on' : ''}">${SECTION_TITLES[k]}</button>`).join('');
  tabs.querySelectorAll('button').forEach(b => (b as HTMLElement).onclick = () => { tab = (b as HTMLElement).dataset.tab as SoundSection; render(); });
  const q = (($('sa-filter') as HTMLInputElement).value || '').toLowerCase();
  const slots = SOUND_SLOTS.filter(s => s.section === tab && (!q || s.id.includes(q) || s.label.toLowerCase().includes(q)));
  $('sa-list').innerHTML = slots.map(s => {
    const mine = files.filter(f => f.slot === s.id), f = s.freq ? AU.slotFreq(s.id) : null;
    return `<div class="sa-slot" data-slot="${s.id}">
      <div class="sa-row"><div class="sa-name"><b>${esc(s.label)}</b><code>${s.id}</code></div>
        <button data-act="play" title="Play">&#9654;</button><button data-act="up" title="Upload">Upload</button>
        ${mine.length ? '<button data-act="reset" title="Back to the default sound">Reset</button>' : ''}${s.covers && mine.length ? `<button data-act="all" title="Copy these uploads to all ${s.covers.length} slots it covers">Set to all</button>` : ''}</div>
      <div class="sa-sub sa-src">Plays now: <b>${srcLabel(s.id)}</b>${s.covers ? ` · default for ${s.covers.length} slots` : ''}</div>
      ${SH.sharedManifest().some(e => e.slot === s.id) ? `<div class="sa-sub">Shared for everyone: ${SH.sharedManifest().filter(e => e.slot === s.id).length} file(s)${mine.length ? ' (your own upload plays on this device)' : ''}</div>` : ''}
      <div class="sa-sub">${mine.length ? `${mine.length} upload${mine.length > 1 ? 's' : ''} (random, at most one repeat in a row)` : s.legacy.length ? 'Default: ' + s.legacy.join(', ') : 'Default: none' + (s.id.endsWith('_empty') ? ' (built-in click)' : s.id === 'powerup_loop' ? ' (built-in shimmer)' : '')}</div>
      ${f ? `<div class="sa-freq">Every <input type="number" min="0" max="600" step="0.5" data-f="min" value="${f.min}"> to <input type="number" min="0" max="600" step="0.5" data-f="max" value="${f.max}"> s${s.loop ? ' (0 to 0 = loop)' : ''}</div>` : ''}
      ${mine.map(m => `<div class="sa-file" data-id="${esc(m.id)}"><span>${esc(m.name)} <small>${(m.size / 1024).toFixed(0)} KB</small></span><button data-act="fplay">&#9654;</button><button data-act="frep">Replace</button><button data-act="fdel">Delete</button></div>`).join('')}
    </div>`;
  }).join('') || '<p class="sa-note">No slots match.</p>';
  $('sa-list').querySelectorAll('.sa-slot').forEach(el => {
    const slot = SOUND_SLOTS.find(s => s.id === (el as HTMLElement).dataset.slot)!;
    el.querySelectorAll('button').forEach(b => (b as HTMLElement).onclick = async () => {
      const act = (b as HTMLElement).dataset.act, fid = (b.closest('.sa-file') as HTMLElement | null)?.dataset.id;
      if (act === 'play') AU.previewSlot(slot.id);
      else if (act === 'up') pickFile(true, fl => addFiles(slot, fl));
      else if (act === 'all') { await setToAll(slot); }
      else if (act === 'reset') { await clearSlot(slot.id); files = await allSounds(); msg(`${slot.id} is back to its default.${await mirror(slot.id)}`); await refresh(); }
      else if (act === 'fplay' && fid) AU.previewFile(slot.id, fid);
      else if (act === 'frep' && fid) pickFile(false, fl => addFiles(slot, fl, fid));
      else if (act === 'fdel' && fid) { await deleteSound(fid); files = await allSounds(); msg('Deleted.' + await mirror(slot.id)); await refresh(); }
    });
    el.querySelectorAll('.sa-freq input').forEach(inp => (inp as HTMLInputElement).onchange = () => {
      const box = el.querySelector('.sa-freq')!, min = +(box.querySelector('[data-f=min]') as HTMLInputElement).value, max = +(box.querySelector('[data-f=max]') as HTMLInputElement).value;
      AU.setSlotFreq(slot.id, { min, max }); const f = AU.slotFreq(slot.id);
      (box.querySelector('[data-f=min]') as HTMLInputElement).value = String(f.min); (box.querySelector('[data-f=max]') as HTMLInputElement).value = String(f.max);
      msg(`${slot.id}: every ${f.min}-${f.max} s.`);
    });
  });
}
function sharedPanel() {
  const ctl = $('sa-shared-ctl'), st = $('sa-shared-state');
  const draw = () => {
    if (!SH.sharedConfigured()) { st.textContent = 'not set up yet, so uploads stay on this device (see SHARED_SOUNDS_SETUP.md).'; ctl.classList.add('hidden'); return; }
    ctl.classList.remove('hidden');
    st.textContent = SH.sharedStatus() + (SH.getSecret() ? ' · secret saved on this device' : ' · enter the admin secret to publish');
    ($('sa-shared-on') as HTMLInputElement).checked = SH.publishOn();
  };
  $('sa-shared-save').onclick = async () => {
    const v = ($('sa-shared-secret') as HTMLInputElement).value.trim(); if (!v) { SH.setSecret(''); msg('Secret removed from this device.'); draw(); return; }
    SH.setSecret(v); const r = await SH.verifySecret();
    if (r.ok) { ($('sa-shared-secret') as HTMLInputElement).value = ''; msg('Secret accepted. New uploads now go to everyone.'); } else { SH.setSecret(''); msg(r.msg, true); }
    draw();
  };
  ($('sa-shared-on') as HTMLInputElement).onchange = e => { SH.setPublishOn((e.target as HTMLInputElement).checked); draw(); };
  $('sa-shared-publish').onclick = async () => {
    if (!SH.canPublish()) { msg('Save the admin secret first (and keep sharing switched on).', true); return; }
    files = await allSounds(); const slots = [...new Set(files.map(f => f.slot))]; let n = 0;
    for (const sl of slots) { const r = await SH.mirrorSlot(sl, files.filter(f => f.slot === sl).map(f => ({ name: f.name, data: f.data }))); if (!r.ok) { msg(r.msg, true); return; } n++; }
    msg(`Published ${n} slot(s) to everyone.`); draw(); render();
  };
  $('sa-shared-wipe').onclick = async () => {
    if (!SH.getSecret()) { msg('Save the admin secret first.', true); return; }
    if (typeof confirm === 'function' && !(window as any).__gyNoConfirm && !confirm('Remove every shared sound for all players? Built-in sounds come back.')) return;
    const r = await SH.unpublishAll(); if (!r.ok) { msg(r.msg, true); return; }
    await SH.syncShared(); msg('All shared sounds removed.'); draw(); render();
  };
  draw(); return draw;
}
export function openSoundAdmin() { $('sound-admin').classList.remove('hidden'); msg(''); drawShared(); refresh(); }
let drawShared = () => {};
export function initSoundAdmin(isAdmin: () => boolean) {
  drawShared = sharedPanel();
  const sync = () => $('t-soundadmin').classList.toggle('hidden', !isAdmin());
  $('t-soundadmin').onclick = () => { if (isAdmin()) openSoundAdmin(); };
  $('sa-close').onclick = () => $('sound-admin').classList.add('hidden');
  ($('sa-filter') as HTMLInputElement).oninput = () => render();
  // AH: one-click sound pack: every uploaded file + manifest.json (file -> game slot, name, credits)
  $('sa-export').onclick = async () => {
    const all = await allSounds(); if (!all.length) { msg('No uploaded sounds to export yet.', true); return; }
    const { makeZip } = await import('./zip');
    const used = new Set<string>(), entries = all.map(f => { let fn = 'sounds/' + f.name; for (let i = 2; used.has(fn); i++) fn = 'sounds/' + i + '-' + f.name; used.add(fn); return { f, fn }; });
    const manifest = { format: 'groanyard-sound-pack', version: 1, exported: new Date().toISOString(), files: entries.map(({ f, fn }) => ({ file: fn, slot: f.slot, slotName: SOUND_SLOTS.find(s => s.id === f.slot)?.label || f.slot, name: f.name, original: f.orig, type: f.type, bytes: f.size, credits: 'Uploaded as ' + (f.orig || f.name) + '. Author/license: fill in.' })) };
    const zip = makeZip([{ name: 'manifest.json', data: new TextEncoder().encode(JSON.stringify(manifest, null, 2)) }, ...entries.map(({ f, fn }) => ({ name: fn, data: new Uint8Array(f.data) }))]);
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([zip as Uint8Array<ArrayBuffer>], { type: 'application/zip' })); a.download = 'sound-pack.zip'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    msg(`Exported ${all.length} file(s).`);
  };
  $('sa-resetall').onclick = async () => { if (!confirm('Remove every uploaded sound on this device?')) return; await clearAllSounds(); msg('All slots back to default.'); await refresh(); };
  (window as any).__gySoundAdmin = { open: openSoundAdmin, sync, addFiles: (slot: string, fl: File[]) => addFiles(SOUND_SLOTS.find(s => s.id === slot)!, fl), setTab: (t: SoundSection) => { tab = t; render(); }, setToAll: (slot: string) => setToAll(SOUND_SLOTS.find(s => s.id === slot)!) };
  sync();
  return sync;
}
