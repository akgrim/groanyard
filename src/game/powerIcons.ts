/* Original power-up tokens (no copied icons): one family look, a round brass-rimmed token with a dark enamel
   face, a soft green glow and a cream emblem. Drawn in code at any size. */
export const POWER_TINT: Record<string, string> = {
  fullclip: '#ffd84a', twicenice: '#7ef09a', bigboom: '#ff7a3d', onetap: '#9cc4ff', boardblitz: '#e0a868', firesale: '#ff5a3a'
};
export function drawPowerIcon(x: CanvasRenderingContext2D, type: string, S = 96, glow = true) {
  const c = S / 2, R = S * 0.36, tint = POWER_TINT[type] || '#e8e0c0';
  x.save(); x.clearRect(0, 0, S, S);
  if (glow) { const g = x.createRadialGradient(c, c, R * 0.6, c, c, S * 0.5); g.addColorStop(0, 'rgba(150,255,120,0.55)'); g.addColorStop(1, 'rgba(150,255,120,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S); }
  // rim
  const rim = x.createLinearGradient(0, c - R, 0, c + R); rim.addColorStop(0, '#f4dc8a'); rim.addColorStop(0.5, '#b88a2e'); rim.addColorStop(1, '#6a4a14');
  x.fillStyle = rim; x.beginPath(); x.arc(c, c, R, 0, Math.PI * 2); x.fill();
  // enamel face with a tint ring
  const face = x.createRadialGradient(c - R * 0.3, c - R * 0.3, R * 0.1, c, c, R * 0.85); face.addColorStop(0, '#3a3e3a'); face.addColorStop(1, '#121412');
  x.fillStyle = face; x.beginPath(); x.arc(c, c, R * 0.82, 0, Math.PI * 2); x.fill();
  x.strokeStyle = tint; x.lineWidth = S * 0.025; x.beginPath(); x.arc(c, c, R * 0.74, 0, Math.PI * 2); x.stroke();
  // emblem
  const u = R / 30, cream = '#f6eed6';
  x.translate(c, c); x.scale(u, u);
  x.fillStyle = cream; x.strokeStyle = cream; x.lineCap = 'round'; x.lineJoin = 'round';
  if (type === 'fullclip') { // three cartridges
    for (const dx of [-11, 0, 11]) { x.fillStyle = '#d9a23a'; x.fillRect(dx - 4, -4, 8, 16); x.fillStyle = cream; x.beginPath(); x.moveTo(dx - 4, -4); x.quadraticCurveTo(dx, -18, dx + 4, -4); x.fill(); x.fillStyle = '#6a4a14'; x.fillRect(dx - 4, 10, 8, 3); }
  } else if (type === 'twicenice') { // "x2" in a badge script
    x.font = 'bold 30px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = tint; x.fillText('\u00d72', 0, 2);
  } else if (type === 'bigboom') { // round bomb with fuse spark
    x.beginPath(); x.arc(-2, 4, 13, 0, Math.PI * 2); x.fill(); x.fillStyle = '#121412'; x.beginPath(); x.arc(-6, 0, 4, 0, Math.PI * 2); x.fill();
    x.strokeStyle = cream; x.lineWidth = 3; x.beginPath(); x.moveTo(6, -6); x.quadraticCurveTo(12, -14, 16, -12); x.stroke();
    x.fillStyle = tint; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; x.beginPath(); x.arc(17 + Math.cos(a) * 5, -13 + Math.sin(a) * 5, 1.8, 0, Math.PI * 2); x.fill(); }
  } else if (type === 'onetap') { // a grinning cartoon skull, our own drawing
    x.beginPath(); x.ellipse(0, -3, 15, 14, 0, 0, Math.PI * 2); x.fill(); x.fillRect(-9, 6, 18, 9);
    x.fillStyle = '#121412'; x.beginPath(); x.ellipse(-6, -3, 4.5, 5, 0, 0, Math.PI * 2); x.ellipse(6, -3, 4.5, 5, 0, 0, Math.PI * 2); x.fill();
    x.beginPath(); x.moveTo(0, 2); x.lineTo(-2.5, 7); x.lineTo(2.5, 7); x.fill();
    for (const dx of [-5, 0, 5]) x.fillRect(dx - 0.8, 10, 1.6, 5);
  } else if (type === 'boardblitz') { // hammer crossing a plank
    x.save(); x.rotate(-0.5); x.fillStyle = '#c99a5a'; x.fillRect(-18, -4, 36, 8); x.fillStyle = '#6a4a24'; for (const dx of [-12, 12]) { x.beginPath(); x.arc(dx, 0, 1.8, 0, Math.PI * 2); x.fill(); } x.restore();
    x.save(); x.rotate(0.6); x.fillStyle = '#8a5a2a'; x.fillRect(-2.5, -6, 5, 24); x.fillStyle = cream; x.fillRect(-10, -14, 20, 8); x.restore();
  } else if (type === 'firesale') { // price tag with a flame
    x.beginPath(); x.moveTo(-14, -8); x.lineTo(6, -8); x.lineTo(16, 2); x.lineTo(6, 12); x.lineTo(-14, 12); x.closePath(); x.fill();
    x.fillStyle = '#121412'; x.beginPath(); x.arc(-8, 2, 2.5, 0, Math.PI * 2); x.fill();
    x.fillStyle = tint; x.beginPath(); x.moveTo(2, 8); x.quadraticCurveTo(-6, 0, 2, -8); x.quadraticCurveTo(2, -2, 6, -2); x.quadraticCurveTo(10, 4, 2, 8); x.fill();
  } else { x.font = 'bold 26px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('?', 0, 2); }
  x.restore();
  // top-left sheen
  x.save(); x.globalAlpha = 0.25; x.fillStyle = '#fff'; x.beginPath(); x.ellipse(c - R * 0.35, c - R * 0.45, R * 0.35, R * 0.16, -0.6, 0, Math.PI * 2); x.fill(); x.restore();
}
/** Replace the drop_* textures with the drawn tokens (and a small no-glow copy for arrows). */
export function installPowerIcons(scene: Phaser.Scene, ids: string[]) {
  for (const id of ids) for (const [key, S, glow] of [['drop_' + id, 96, true], ['dropmini_' + id, 40, false]] as [string, number, boolean][]) {
    if (scene.textures.exists(key)) scene.textures.remove(key);
    const cv = document.createElement('canvas'); cv.width = S; cv.height = S; drawPowerIcon(cv.getContext('2d')!, id, S, glow);
    scene.textures.addCanvas(key, cv);
  }
}
