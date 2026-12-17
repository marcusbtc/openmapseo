import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;

function derive(password, salt) {
  return scryptSync(String(password).normalize("NFKC"), salt, KEY_LENGTH);
}

export function hashPasswordSync(password) {
  const salt = randomBytes(16);
  return `scrypt.${salt.toString("base64url")}.${derive(password, salt).toString("base64url")}`;
}

export function verifyPasswordSync(password, stored) {
  const [algorithm, salt, hash] = String(stored).split(".");
  if (algorithm !== "scrypt" || !salt || !hash) return false;
  const computed = derive(password, Buffer.from(salt, "base64url"));
  const expected = Buffer.from(hash, "base64url");
  return computed.length === expected.length && timingSafeEqual(computed, expected);
}
