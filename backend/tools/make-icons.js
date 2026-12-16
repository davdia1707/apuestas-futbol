// Genera los iconos PNG de la app (sin dependencias).
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc32 = buf => { let c = -1; for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};

function png(size) {
  const px = Buffer.alloc(size * (size * 4 + 1));
  const bg = [15, 18, 22], green = [61, 220, 151], white = [232, 236, 241];
  const cx = size / 2, cy = size / 2, R = size * 0.30;
  // Línea ascendente (gráfica) dentro del círculo
  const pts = [[0.22, 0.66], [0.40, 0.52], [0.55, 0.60], [0.78, 0.34]].map(([x, y]) => [x * size, y * size]);
  const distSeg = (x, y, [x1, y1], [x2, y2]) => { const dx = x2 - x1, dy = y2 - y1; const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy))); return Math.hypot(x - x1 - t * dx, y - y1 - t * dy); };
  for (let y = 0; y < size; y++) {
    px[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let c = bg;
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
      if (d < R) c = green;
      let ld = Infinity;
      for (let i = 0; i < pts.length - 1; i++) ld = Math.min(ld, distSeg(x + 0.5, y + 0.5, pts[i], pts[i + 1]));
      if (ld < size * 0.035) c = white;
      const o = y * (size * 4 + 1) + 1 + x * 4;
      px[o] = c[0]; px[o + 1] = c[1]; px[o + 2] = c[2]; px[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(px)), chunk('IEND', Buffer.alloc(0))]);
}

const dir = path.join(ROOT, 'app', 'icons');
fs.mkdirSync(dir, { recursive: true });
for (const s of [192, 512]) fs.writeFileSync(path.join(dir, `icon-${s}.png`), png(s));
console.log('Iconos generados en app/icons');
