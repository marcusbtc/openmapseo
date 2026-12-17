import { createWriteStream, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["test", "node_modules", "sample", "script", "dist"]);
const SKIP_FILE = new Set(["package.json", "package-lock.json", "tsconfig.json", "chrome-types.d.ts"]);

export function crc32(buf) {
  let c = ~0;
  for (const byte of buf) {
    c ^= byte;
    for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

export function list(dir = ROOT, base = "") {
  const output = [];
  for (const name of readdirSync(dir)) {
    if (!base && (SKIP.has(name) || SKIP_FILE.has(name))) continue;
    if (name.endsWith(".d.mts")) continue;
    const path = join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (statSync(path).isDirectory()) output.push(...list(path, rel));
    else output.push({ name: rel, data: readFileSync(path) });
  }
  return output.sort((a, b) => a.name.localeCompare(b.name));
}

function u16(value) {
  const buf = Buffer.alloc(2);
  buf.writeUInt16LE(value);
  return buf;
}

function u32(value) {
  const buf = Buffer.alloc(4);
  buf.writeUInt32LE(value >>> 0);
  return buf;
}

export function zipStore(inputs) {
  const locations = [];
  const central = [];
  let offset = 0;
  for (const input of inputs) {
    const name = Buffer.from(input.name);
    const crc = crc32(input.data);
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(input.data.length),
      u32(input.data.length),
      u16(name.length),
      u16(0),
      name,
      input.data,
    ]);
    locations.push(local);
    central.push(Buffer.concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(crc),
      u32(input.data.length),
      u32(input.data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    ]));
    offset += local.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(inputs.length),
    u16(inputs.length),
    u32(dir.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locations, dir, end]);
}

const direct = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (direct) {
  const destination = join(ROOT, "dist", "openmapseo.zip");
  mkdirSync(join(ROOT, "dist"), { recursive: true });
  const file = createWriteStream(destination);
  file.end(zipStore(list()));
  console.log(destination);
}
