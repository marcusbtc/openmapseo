import { randomBytes } from "node:crypto";
import { chownSync, lstatSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual, parseEnv } from "node:util";

const SETTING = /^(\s*(?:export\s+)?([\w.-]+)(?:\s*=\s*?|:\s+?))(\s*'(?:\\'|[^'])*'|\s*"(?:\\"|[^"])*"|\s*`(?:\\`|[^`])*`|[^#\r\n]+)?\s*(?:#.*)?$/gm;
const QUOTES = ['"', "'", "`"];
const READERS = [envValues, (text) => ({ ...parseEnv(text) })];

export function readEnvFile(file) {
  if (!lstatSync(file, { throwIfNoEntry: false })) return null;
  const bytes = readFileSync(file);
  const text = bytes.toString("utf8");
  if (text.includes("\0") || !Buffer.from(text, "utf8").equals(bytes)) throw new Error(`${file} is not text in UTF-8, so the app cannot read all of it. Save it in that encoding.`);
  return text;
}

export function envValues(text) {
  const settings = text.replace(/\r\n?/g, "\n").matchAll(SETTING);
  return Object.fromEntries([...settings].map(([, , name, written = ""]) => [name, unquoted(written)]));
}

export function withEnvValues(text, values) {
  const current = envValues(text);
  const changes = Object.entries(values).filter(([name, value]) => current[name] !== value);
  const next = changes.reduce((changed, [name, value]) => withEnvValue(changed, name, value), text);
  const reads = READERS.every((read) => isDeepStrictEqual(read(next), { ...read(text), ...Object.fromEntries(changes) }));
  if (!reads) throw new Error(`The app would not read ${changes.map(([name]) => name).join(", ")} back as it should. Look for a quote without its pair in .env.`);
  return next;
}

export function lineNaming(text, name) {
  const named = new RegExp(`^[^=#]*(?<![\\w.-])${name}(?![\\w.-])`, "i");
  const empty = new RegExp(`^\\s*(?:export\\s+)?${name}\\s*[=:]\\s*(["'\`]?)\\s*\\1\\s*(?:#.*)?$`, "i");
  return text.split(/\r\n?|\n/).findIndex((line) => named.test(line) && !empty.test(line)) + 1;
}

export function replaceEnvFile(file, text) {
  const target = lstatSync(file, { throwIfNoEntry: false }) ? realpathSync(file) : file;
  const partial = `${target}.${randomBytes(6).toString("hex")}.partial`;
  try {
    writeFileSync(partial, text, { flag: "wx", mode: 0o600, flush: true });
    keepOwner(target, partial);
    renameSync(partial, target);
  } catch (error) {
    rmSync(partial, { force: true });
    throw error;
  }
}

function unquoted(written) {
  const value = written.trim();
  const inside = value.replace(/^(['"`])([\s\S]*)\1$/gm, "$2");
  return value.startsWith('"') ? inside.replace(/\\n/g, "\n").replace(/\\r/g, "\r") : inside;
}

function quoted(name, value) {
  const written = QUOTES.map((quote) => `${quote}${value}${quote}`).find((text) => READERS.every((read) => read(`${name}=${text}`)[name] === value));
  if (!written || value.includes("$")) throw new Error(`The app would read another ${name}, because it has a dollar sign or quotes. In an address, write %24 for $ and %22 for a double quote.`);
  return written;
}

function withEnvValue(text, name, value) {
  const setting = [...text.matchAll(SETTING)].findLast((match) => match[2] === name);
  if (!setting) {
    const newline = text.includes("\r\n") ? "\r\n" : "\n";
    const gap = text === "" || text.endsWith("\n") ? "" : newline;
    return `${text}${gap}${name}=${quoted(name, value)}${newline}`;
  }
  const [, before, , written = ""] = setting;
  const indent = written.trim() ? written.slice(0, written.indexOf(written.trim())) : "";
  const after = setting.index + before.length + indent.length + written.trim().length;
  return `${text.slice(0, setting.index)}${before.replace(/:\s$/, "=")}${indent}${quoted(name, value)}${text.slice(after)}`;
}

function keepOwner(target, partial) {
  const owner = statSync(target, { throwIfNoEntry: false });
  if (!owner || owner.uid === statSync(partial).uid) return;
  try {
    chownSync(partial, owner.uid, owner.gid);
  } catch {
    throw new Error(`${target} belongs to another user. Run the setup as that user.`);
  }
}
