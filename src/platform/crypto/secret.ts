import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

let cache: Buffer | null = null;

export function systemSecret(): Buffer {
  if (cache) return cache;
  const env = process.env.APP_SECRET?.trim();
  if (env && env.length >= 16) return (cache = createHash("sha256").update(env).digest());
  if (process.env.VERCEL) throw new Error("Set APP_SECRET (32 or more random characters) in the Vercel project.");
  const secretFile = path.join(/* turbopackIgnore: true */ process.cwd(), "dados", ".segredo");
  if (!existsSync(secretFile)) {
    mkdirSync(path.dirname(secretFile), { recursive: true });
    writeFileSync(secretFile, randomBytes(32).toString("base64url"), { mode: 0o600 });
  }
  return (cache = createHash("sha256").update(readFileSync(secretFile, "utf8").trim()).digest());
}
