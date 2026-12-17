import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

import { systemSecret as masterKey } from "@/platform/crypto/secret";

const CIPHER = "aes-256-gcm";
const FORMAT_VERSION = "v1";
const IV_BYTES = 12;

export function encryptSecret(plainText: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(CIPHER, masterKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  return [FORMAT_VERSION, iv, cipher.getAuthTag(), encrypted].map((part) => (typeof part === "string" ? part : part.toString("base64"))).join(":");
}

export function decryptSecret(stored: string): string {
  const [version, iv, authTag, encrypted] = stored.split(":");
  if (version !== FORMAT_VERSION || !iv || !authTag || !encrypted) throw new Error("Stored secret has an unknown format.");
  try {
    const decipher = createDecipheriv(CIPHER, masterKey(), Buffer.from(iv, "base64"));
    decipher.setAuthTag(Buffer.from(authTag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(encrypted, "base64")), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Could not decrypt the stored secret. Did APP_SECRET change?");
  }
}
