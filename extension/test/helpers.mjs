import { generateKeyPairSync, sign } from "node:crypto";

export function keyPair() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const x = publicKey.export({ format: "jwk" }).x;
  if (typeof x !== "string") throw new Error("public key without coordinate");
  const raw = new Uint8Array(Buffer.from(x, "base64url"));
  return { privateKey, raw: raw };
}

export function emit(privateKey, payload) {
  const body = JSON.stringify(payload);
  const b64 = Buffer.from(body).toString("base64url");
  const prefix = `v1.${b64}`;
  const signature = sign(null, Buffer.from(prefix), privateKey);
  return `${prefix}.${Buffer.from(signature).toString("base64url")}`;
}

export function validPayload(expSeconds) {
  return { v: 1, exp: expSeconds, jti: "test-token-1" };
}

export function clock(ms) {
  return () => ms;
}
