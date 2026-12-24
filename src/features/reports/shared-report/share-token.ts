import { randomBytes } from "node:crypto";

const SHARE_TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

export function newShareToken(): string {
  return randomBytes(24).toString("base64url");
}

export function isShareToken(value: unknown): value is string {
  return typeof value === "string" && SHARE_TOKEN.test(value);
}
