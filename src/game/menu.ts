/* Title menu: panels on the big TV. The room under the TV is a real level now (see sim/menuRoom.ts
   and GameScene's menu mode): Mace-on strapped in a chair, wiggle both controls to break free. */
export type Panel = 'main' | 'play' | 'settings' | 'scores' | 'online' | 'account' | 'legal' | 'chat';
const PANELS: Panel[] = ['main', 'play', 'settings', 'scores', 'online', 'account', 'legal', 'chat'];
const $ = (id: string) => document.getElementById(id) as HTMLElement;

export const onPanel: Partial<Record<Panel, () => void>> = {};

export function showPanel(p: Panel) {
  for (const id of PANELS) $('tv-' + id)?.classList.toggle('hidden', id !== p);
  onPanel[p]?.();
}

export function initMenu() {
  $('m-play').onclick = () => showPanel('play');
  $('m-settings').onclick = () => showPanel('settings');
  $('m-scores').onclick = () => showPanel('scores');
  $('m-online').onclick = () => showPanel('online');
  $('m-chat').onclick = () => showPanel('chat');
  $('m-account').onclick = () => showPanel('account');
  for (const b of Array.from(document.querySelectorAll('.tvback'))) (b as HTMLElement).onclick = () => showPanel('main');
}
