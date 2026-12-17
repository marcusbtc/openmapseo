import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";

const SPKI = Buffer.from("302a300506032b6570032100", "hex");
const PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
const FIELDS = new Set(["v", "exp", "jti"]);

export function seedPair(seed: Uint8Array): { privateKey: KeyObject; publicKey: Uint8Array } {
  if (seed.byteLength !== 32) throw new Error("seed must be 32 bytes");
  const privateValue = createPrivateKey({ key: Buffer.concat([PKCS8, Buffer.from(seed)]), format: "der", type: "pkcs8" });
  const jwk = privateValue.export({ format: "jwk" }) as { x?: string };
  if (!jwk.x) throw new Error("missing public key");
  return { privateKey: privateValue, publicKey: new Uint8Array(Buffer.from(jwk.x, "base64url")) };
}

export function envKey(value: string | undefined): { privateKey: KeyObject; publicKey: Uint8Array } | null {
  if (!value) return null;
  const seed = Buffer.from(value, "base64url");
  if (seed.length !== 32) return null;
  return seedPair(seed);
}

export function signToken(privateValue: KeyObject, payload: { v: 1; exp: number; jti: string }): string {
  const b64 = Buffer.from(JSON.stringify({ v: payload.v, exp: payload.exp, jti: payload.jti })).toString("base64url");
  const prefix = `v1.${b64}`;
  const signature = sign(null, Buffer.from(prefix), privateValue);
  return `${prefix}.${signature.toString("base64url")}`;
}

export function openToken(
  raw: string,
  publicValue: Uint8Array,
  now: number,
): { ok: true; jti: string; exp: number } | { ok: false; code: string } {
  if (typeof raw !== "string") return { ok: false, code: "malformed" };
  const parts = raw.split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || parts[1] === "" || parts[2] === "") return { ok: false, code: "malformed" };
  const [version, payloadB64, signatureB64] = parts;
  let signatureOk = false;
  try {
    const key = createPublicKey({ key: Buffer.concat([SPKI, Buffer.from(publicValue)]), format: "der", type: "spki" });
    signatureOk = verify(null, Buffer.from(`${version}.${payloadB64}`), key, Buffer.from(signatureB64, "base64url"));
  } catch {
    return { ok: false, code: "malformed" };
  }
  if (!signatureOk) return { ok: false, code: "signature" };
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return { ok: false, code: "malformed" };
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) return { ok: false, code: "malformed" };
  const fields = payload as Record<string, unknown>;
  for (const field of Object.keys(fields)) {
    if (!FIELDS.has(field)) return { ok: false, code: "forbidden-field" };
  }
  if (fields.v !== 1 || typeof fields.jti !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(fields.jti)) {
    return { ok: false, code: "malformed" };
  }
  if (typeof fields.exp !== "number" || fields.exp * 1000 <= now) return { ok: false, code: "expired" };
  return { ok: true, jti: fields.jti, exp: fields.exp };
}
