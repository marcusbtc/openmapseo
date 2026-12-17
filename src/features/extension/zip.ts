import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SKIP_FOLDERS = new Set(["test", "node_modules", "sample", "script", "dist"]);
const SKIP_FILES = new Set(["package.json", "package-lock.json", "tsconfig.json", "chrome-types.d.ts"]);

const PUBLIC_KEY_FILE = "lib/public-key.mjs";

export type ZipInput = { name: string; data: Uint8Array };

export function crc32(data: Uint8Array): number {
  let c = ~0;
  for (const byte of data) {
    c ^= byte;
    for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

export function extensionFiles(root: string, base = ""): ZipInput[] {
  const output: ZipInput[] = [];
  for (const name of readdirSync(path.join(root, base))) {
    if (!base && (SKIP_FOLDERS.has(name) || SKIP_FILES.has(name))) continue;
    if (name.startsWith(".") || name.endsWith(".d.mts")) continue;
    const relative = base ? `${base}/${name}` : name;
    const full = path.join(root, relative);
    if (statSync(full).isDirectory()) output.push(...extensionFiles(root, relative));
    else output.push({ name: relative, data: readFileSync(full) });
  }
  return output.sort((a, b) => a.name.localeCompare(b.name));
}

export function publicKeyModule(publicKey: Uint8Array): string {
  return `export const PUBLIC_KEY = new Uint8Array([${Array.from(publicKey).join(", ")}]);\n`;
}

export function withPublicKey(inputs: readonly ZipInput[], publicKey: Uint8Array): ZipInput[] {
  if (publicKey.byteLength !== 32) throw new Error("public key must be 32 bytes");
  if (!inputs.some((input) => input.name === PUBLIC_KEY_FILE)) throw new Error("extension public key file is missing");
  return inputs.map((input) => (input.name === PUBLIC_KEY_FILE ? { name: input.name, data: Buffer.from(publicKeyModule(publicKey)) } : input));
}

function u16(value: number): Buffer {
  const buffer = Buffer.alloc(2);
  buffer.writeUInt16LE(value);
  return buffer;
}

function u32(value: number): Buffer {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32LE(value >>> 0);
  return buffer;
}

export function zipStore(inputs: readonly ZipInput[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const input of inputs) {
    const name = Buffer.from(input.name);
    const crc = crc32(input.data);
    const size = input.data.length;
    const local = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), u32(size), u32(size), u16(name.length), u16(0), name, input.data]);
    locals.push(local);
    central.push(
      Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0), u32(crc), u32(size), u32(size), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name]),
    );
    offset += local.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(inputs.length), u16(inputs.length), u32(directory.length), u32(offset), u16(0)]);
  return Buffer.concat([...locals, directory, end]);
}

export function extensionVersion(inputs: readonly ZipInput[]): string {
  const manifest = inputs.find((input) => input.name === "manifest.json");
  if (!manifest) return "0";
  try {
    const version = (JSON.parse(Buffer.from(manifest.data).toString("utf8")) as { version?: unknown }).version;
    return typeof version === "string" && /^[0-9.]{1,20}$/.test(version) ? version : "0";
  } catch {
    return "0";
  }
}
