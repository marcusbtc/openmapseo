import { KEYS } from "./storage-keys.mjs";

const STORAGE_KEY = KEYS.pairing;
const FIELDS = new Set(["v", "exp", "jti"]);

function base64UrlBytes(text) {
  const missing = text.length % 4 === 0 ? 0 : 4 - (text.length % 4);
  const b64 = text.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat(missing);
  const bin = atob(b64);
  const output = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) output[i] = bin.charCodeAt(i);
  return output;
}

export async function verifyToken(raw, publicKeyBytes, now = () => Date.now()) {
  if (typeof raw !== "string") return { ok: false, code: "malformed" };
  const parts = raw.split(".");
  if (parts.length !== 3 || parts[0] !== "v1" || parts[1] === "" || parts[2] === "") {
    return { ok: false, code: "malformed" };
  }
  const [version, payloadB64, signatureB64] = parts;
  let validSignature = false;
  try {
    const data = new TextEncoder().encode(`${version}.${payloadB64}`);
    const signature = base64UrlBytes(signatureB64);
    const key = await crypto.subtle.importKey("raw", publicKeyBytes, { name: "Ed25519" }, false, ["verify"]);
    validSignature = await crypto.subtle.verify({ name: "Ed25519" }, key, signature, data);
  } catch {
    return { ok: false, code: "malformed" };
  }
  if (!validSignature) return { ok: false, code: "signature" };

  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(base64UrlBytes(payloadB64)));
  } catch {
    return { ok: false, code: "malformed" };
  }
  if (payload === null || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, code: "malformed" };
  }
  for (const field of Object.keys(payload)) {
    if (!FIELDS.has(field)) return { ok: false, code: "forbidden-field" };
  }
  if (payload.v !== 1 || typeof payload.jti !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(payload.jti)) {
    return { ok: false, code: "malformed" };
  }
  if (typeof payload.exp !== "number" || payload.exp * 1000 <= now()) {
    return { ok: false, code: "expired" };
  }
  return { ok: true, token: raw };
}

export function memoryStore(initial = null) {
  let value = initial;
  return {
    async read() {
      return value;
    },
    async write(next) {
      if (next == null) {
        value = null;
        return;
      }
      if (typeof next !== "string") return;
      value = next;
    },
  };
}

export function chromeStore(area) {
  return {
    async read() {
      const pack = await area.get(STORAGE_KEY);
      const value = pack?.[STORAGE_KEY];
      return typeof value === "string" ? value : null;
    },
    async write(next) {
      if (next == null) {
        await area.remove(STORAGE_KEY);
        return;
      }
      if (typeof next !== "string") return;
      await area.set({ [STORAGE_KEY]: next });
    },
  };
}

export async function savePairing(store, raw, publicKeyBytes, now = () => Date.now()) {
  const verdict = await verifyToken(raw, publicKeyBytes, now);
  if (!verdict.ok) return { ok: false, code: verdict.code };
  if ((await store.read()) !== verdict.token) await store.write(verdict.token);
  return { ok: true, state: "paired" };
}

export async function readPairing(store, publicKeyBytes, now = () => Date.now()) {
  const raw = await store.read();
  if (typeof raw !== "string") return { state: "signedOut" };
  const verdict = await verifyToken(raw, publicKeyBytes, now);
  if (!verdict.ok) {
    await store.write(null);
    return { state: "signedOut" };
  }
  return { state: "paired" };
}
