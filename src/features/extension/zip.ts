import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const SKIP_FOLDERS = new Set(["test", "node_modules", "sample", "script", "dist"]);
const SKIP_FILES = new Set(["package.json", "package-lock.json", "tsconfig.json", "chrome-types.d.ts"]);

const CONFIG_FILE = "lib/config.mjs";
const MANIFEST_FILE = "manifest.json";

export type ZipInput = { name: string; data: Uint8Array };

export type Server = { origin: string; quick: number | null; full: number | null };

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

export function withServer(inputs: readonly ZipInput[], server: Server): ZipInput[] {
  const { protocol, hostname, origin } = new URL(server.origin);
  const changes: Record<string, (data: Uint8Array) => string> = {
    [CONFIG_FILE]: () => `export const SERVER = ${JSON.stringify({ ...server, origin })};\n`,
    [MANIFEST_FILE]: (data) => `${JSON.stringify({ ...JSON.parse(Buffer.from(data).toString("utf8")), host_permissions: [`${protocol}//${hostname}/*`] }, null, 2)}\n`,
  };
  for (const name of Object.keys(changes)) if (!inputs.some((input) => input.name === name)) throw new Error(`extension file is missing: ${name}`);
  return inputs.map((input) => (changes[input.name] ? { name: input.name, data: Buffer.from(changes[input.name](input.data)) } : input));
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
