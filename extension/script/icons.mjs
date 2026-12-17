import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(kind, data) {
  const name = Buffer.from(kind);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([size, name, data, crc]);
}

function png(n) {
  const raw = Buffer.alloc((n * 4 + 1) * n);
  for (let y = 0; y < n; y += 1) {
    const row = y * (n * 4 + 1);
    raw[row] = 0;
    for (let x = 0; x < n; x += 1) {
      const [r, g, b, a] = color((x + 0.5) / n, (y + 0.5) / n);
      const i = row + 1 + x * 4;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
      raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0);
  ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function color(x, y) {
  const margin = 0.08;
  const inside = x > margin && x < 1 - margin && y > margin && y < 1 - margin;
  if (!inside) return [0, 0, 0, 0];
  const dx = x - 0.5;
  const dy = y - 0.38;
  const dist = dx * dx + dy * dy;
  if (dist < 0.012) return [58, 79, 209, 255];
  if (dist < 0.055) return [255, 255, 255, 255];
  const top = 0.48;
  const base = 0.84;
  if (y > top && y < base) {
    const middle = (y - top) / (base - top);
    if (Math.abs(x - 0.5) < 0.14 * (1 - middle)) return [255, 255, 255, 255];
  }
  return [58, 79, 209, 255];
}

const folder = join(ROOT, "icons");
mkdirSync(folder, { recursive: true });
for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(folder, `${size}.png`), png(size));
}
