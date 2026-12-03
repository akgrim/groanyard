// Writes plain placeholder app icons (no image libraries needed). Artur can replace public/icons/*.png.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';
const crcT = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(S) {
  const raw = Buffer.alloc((S * 4 + 1) * S);
  for (let y = 0; y < S; y++) {
    raw[y * (S * 4 + 1)] = 0;
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S; let r = 13, g = 18, b = 16;
      const house = v > 0.42 && v < 0.82 && u > 0.22 && u < 0.78, roof = v <= 0.42 && v > 0.18 && Math.abs(u - 0.5) < (v - 0.18) * 1.2;
      const win = v > 0.52 && v < 0.66 && ((u > 0.3 && u < 0.43) || (u > 0.57 && u < 0.7));
      if (house || roof) { r = 155; g = 226; b = 106; }
      if (win) { r = 13; g = 18; b = 16; if (Math.floor(v * S / (S / 28)) % 2 === 0) { r = 154; g = 112; b = 68; } }
      const o = y * (S * 4 + 1) + 1 + x * 4; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
    }
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(S, 0); ih.writeUInt32BE(S, 4); ih[8] = 8; ih[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
for (const s of [192, 512]) writeFileSync(`public/icons/icon-${s}.png`, png(s));
console.log('icons written');
