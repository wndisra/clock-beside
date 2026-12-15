import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'icon');
mkdirSync(root, { recursive: true });

const colors = {
  teal: [15, 118, 110, 255],
  ink: [28, 25, 23, 255],
  paper: [250, 248, 245, 255],
};

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const name = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (width * 4 + 1);
    raw[row] = 0;
    rgba.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = dx * dx + dy * dy || 1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / len));
  const x = x1 + t * dx;
  const y = y1 + t * dy;
  return Math.hypot(px - x, py - y);
}

function point(cx, cy, degrees, length) {
  const rad = ((degrees - 90) * Math.PI) / 180;
  return [cx + Math.cos(rad) * length, cy + Math.sin(rad) * length];
}

function draw(size, rgbaColor) {
  const pixels = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = cx;
  const radius = size * 0.36;
  const stroke = Math.max(1, size / 12);
  const [hx, hy] = point(cx, cy, 300, radius * 0.48);
  const [mx, my] = point(cx, cy, 60, radius * 0.72);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let cover = 0;
      for (const [ox, oy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ]) {
        const px = x + ox;
        const py = y + oy;
        const ring = Math.abs(Math.hypot(px - cx, py - cy) - radius);
        const hand = Math.min(distToSegment(px, py, cx, cy, hx, hy), distToSegment(px, py, cx, cy, mx, my));
        const dot = Math.hypot(px - cx, py - cy);
        if (ring <= stroke / 2 || hand <= stroke / 2.2 || dot <= stroke / 2.4) cover++;
      }
      if (!cover) continue;
      const i = (y * size + x) * 4;
      pixels[i] = rgbaColor[0];
      pixels[i + 1] = rgbaColor[1];
      pixels[i + 2] = rgbaColor[2];
      pixels[i + 3] = Math.round((rgbaColor[3] * cover) / 4);
    }
  }
  return encodePng(size, size, pixels);
}

for (const size of [16, 32, 48, 96, 128]) {
  writeFileSync(join(root, `${size}.png`), draw(size, colors.teal));
  writeFileSync(join(root, `ink-${size}.png`), draw(size, colors.ink));
  writeFileSync(join(root, `paper-${size}.png`), draw(size, colors.paper));
}
