import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const MIN_LENGTH = 16;

let cache: Buffer | null = null;

const appSecret = () => process.env.APP_SECRET?.trim() ?? "";

export function appSecretIgnored(): boolean {
  const secret = appSecret();
  return secret !== "" && secret.length < MIN_LENGTH && !process.env.VERCEL;
}

export function warnIfAppSecretIgnored(): void {
  if (!appSecretIgnored()) return;
  console.warn(
    `[setup] APP_SECRET has fewer than ${MIN_LENGTH} characters, so the app uses the secret in dados/.segredo instead. To set it right, copy the content of that file into APP_SECRET and restart. With any other value, the keys and tokens already saved can no longer be read.`,
  );
}

export function systemSecret(): Buffer {
  if (cache) return cache;
  const env = appSecret();
  if (env.length >= MIN_LENGTH) return (cache = createHash("sha256").update(env).digest());
  if (process.env.VERCEL) throw new Error("Set APP_SECRET (32 or more random characters) in the Vercel project.");
  const secretFile = path.join(/* turbopackIgnore: true */ process.cwd(), "dados", ".segredo");
  if (!existsSync(secretFile)) {
    mkdirSync(path.dirname(secretFile), { recursive: true });
    writeFileSync(secretFile, randomBytes(32).toString("base64url"), { mode: 0o600 });
  }
  return (cache = createHash("sha256").update(readFileSync(secretFile, "utf8").trim()).digest());
}
