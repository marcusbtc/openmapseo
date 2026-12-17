import "server-only";

import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { hashPasswordSync, verifyPasswordSync } from "@/platform/auth/password-hash.mjs";
import { systemSecret } from "@/platform/crypto/secret";

async function secretKey(): Promise<Buffer> {
  return systemSecret();
}

export async function encrypt(plaintext: string): Promise<string> {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", await secretKey(), iv);
  const body = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return `v1.${iv.toString("base64url")}.${c.getAuthTag().toString("base64url")}.${body.toString("base64url")}`;
}

export async function decrypt(ciphertext: string): Promise<string | null> {
  const [v, iv, tag, body] = ciphertext.split(".");
  if (v !== "v1" || !iv || !tag || !body) return null;
  try {
    const d = createDecipheriv("aes-256-gcm", await secretKey(), Buffer.from(iv, "base64url"));
    d.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

export async function signValue(data: string): Promise<string> {
  return createHmac("sha256", await secretKey()).update(data).digest("base64url");
}

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 24) => randomBytes(bytes).toString("base64url");

export async function hashPassword(password: string): Promise<string> {
  return hashPasswordSync(password);
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  return verifyPasswordSync(password, stored);
}
