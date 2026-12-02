// Generates public/icon-192.png and icon-512.png (white drop on accent, maskable-safe). Run: node scripts/icons.mjs
import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

const inside = (x, y) => { // unit coords
  const cx = 0.5, cy = 0.57, r = 0.19, ty = 0.25, d = cy - ty, tan = Math.tan(Math.asin(r / d));
  if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) return true;
  const yt = cy - (r * r) / d; // tangent point height
  return y >= ty && y <= yt && Math.abs(x - cx) <= (y - ty) * tan;
};
for (const size of [192, 512]) {
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let a = 0; const S = 4;
      for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) a += inside((x + (i + 0.5) / S) / size, (y + (j + 0.5) / S) / size);
      a /= S * S;
      const bg = [0xe0, 0x47, 0x5f], o = y * (size * 3 + 1) + 1 + x * 3;
      for (let c = 0; c < 3; c++) raw[o + c] = Math.round(bg[c] * (1 - a) + 255 * a);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2;
  writeFileSync(`public/icon-${size}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
console.log("ok");
