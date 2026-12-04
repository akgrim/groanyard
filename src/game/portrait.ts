/* Parody crew portraits for the HUD (drawn in code, no real art): four stand-ins for the classic crew. */
export interface Crew { name: string; skin: string; hair: string; hat?: 'cap' | 'ushanka' | 'band' | null; beard?: string; glasses?: boolean; shirt: string }
export const CREW: Crew[] = [
  { name: 'Dempsy', skin: '#d9a27c', hair: '#5a3a1e', hat: 'cap', shirt: '#5b6b3a' },
  { name: 'Nikolai-ish', skin: '#e0ae8c', hair: '#3a2a1e', hat: 'ushanka', beard: '#4a3424', shirt: '#6a3a2a' },
  { name: 'Takeo-san', skin: '#e2b98e', hair: '#141414', hat: 'band', shirt: '#4a4a6a' },
  { name: 'Richtofun', skin: '#eac2a6', hair: '#c8b088', glasses: true, shirt: '#3a3a3a' },
];
/** Each character's colour: their ring, name tag, team list and off-screen arrow. */
export const CREW_COLORS = [0x4aa8ff, 0xff6a4a, 0x5ee07a, 0xffd23a];
export const CREW_CSS = ['#4aa8ff', '#ff6a4a', '#5ee07a', '#ffd23a'];
/** A random character not already taken (online games never repeat one). */
export function pickCrew(taken: number[], rand: () => number = Math.random): number {
  const free = [0, 1, 2, 3].filter(c => !taken.includes(c));
  const pool = free.length ? free : [0, 1, 2, 3];
  return pool[Math.floor(rand() * pool.length) % pool.length];
}
export const crewFor = (playerIndex: number) => CREW[((playerIndex % CREW.length) + CREW.length) % CREW.length];

export function drawPortrait(c: HTMLCanvasElement, idx: number, hurt = 0) {
  const x = c.getContext('2d'); if (!x) return;
  const W = c.width, H = c.height, k = W / 96, p = crewFor(idx);
  x.save(); x.clearRect(0, 0, W, H); x.scale(k, k);
  const g = x.createLinearGradient(0, 0, 0, 96); g.addColorStop(0, '#2c2a24'); g.addColorStop(1, '#121110');
  x.fillStyle = g; x.fillRect(0, 0, 96, 96);
  x.fillStyle = p.shirt; x.beginPath(); x.ellipse(48, 100, 40, 28, 0, 0, Math.PI * 2); x.fill();     // shoulders
  x.fillStyle = p.skin; x.fillRect(40, 62, 16, 14);                                                     // neck
  x.beginPath(); x.ellipse(48, 46, 22, 26, 0, 0, Math.PI * 2); x.fill();                                // head
  x.fillStyle = p.hair; x.beginPath(); x.ellipse(48, 30, 22, 13, 0, Math.PI, 0); x.fill();               // hair
  if (p.beard) { x.fillStyle = p.beard; x.beginPath(); x.ellipse(48, 62, 18, 12, 0, 0, Math.PI); x.fill(); x.fillRect(34, 52, 28, 8); }
  if (p.hat === 'cap') { x.fillStyle = '#4a5a2c'; x.beginPath(); x.ellipse(48, 26, 24, 12, 0, Math.PI, 0); x.fill(); x.fillRect(26, 25, 48, 5); }
  if (p.hat === 'ushanka') { x.fillStyle = '#5a4632'; x.beginPath(); x.ellipse(48, 24, 26, 14, 0, Math.PI, 0); x.fill(); x.fillRect(22, 22, 8, 26); x.fillRect(66, 22, 8, 26); x.fillStyle = '#c03a2a'; x.beginPath(); x.arc(48, 18, 4, 0, Math.PI * 2); x.fill(); }
  if (p.hat === 'band') { x.fillStyle = '#f0f0ea'; x.fillRect(26, 28, 44, 6); x.fillStyle = '#c02a2a'; x.beginPath(); x.arc(48, 31, 3, 0, Math.PI * 2); x.fill(); }
  // eyes, brows, mouth
  x.fillStyle = '#1a1410'; x.fillRect(38, 42, 6, 4); x.fillRect(52, 42, 6, 4);
  x.fillRect(36, 37, 10, 2); x.fillRect(50, 37, 10, 2);
  if (p.glasses) { x.strokeStyle = '#d8d8d0'; x.lineWidth = 2; x.strokeRect(34, 39, 12, 9); x.strokeRect(50, 39, 12, 9); x.beginPath(); x.moveTo(46, 43); x.lineTo(50, 43); x.stroke(); }
  x.fillStyle = '#7a3a2a'; x.fillRect(42, 58, 12, 2);
  if (hurt > 0) { x.fillStyle = `rgba(200,20,20,${Math.min(0.6, hurt)})`; x.fillRect(0, 0, 96, 96); x.fillStyle = '#8a1010'; x.fillRect(56, 30, 3, 14); }
  x.restore();
}
