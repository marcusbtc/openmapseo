import { savePairing, readPairing } from "./pairing.mjs";

export function accountName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  if (!name || name.includes("@")) return null;
  return name;
}

export function creditsOf(value) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) return null;
  return value;
}

export function saveCode(store, code, key, now) {
  return savePairing(store, code, key, now);
}

export async function loadAccount(store, appOrigin, key, call, now) {
  const session = await readPairing(store, key, now);
  if (session.state !== "paired") return { state: "signedOut", name: null, credits: null, notice: null };
  if (!appOrigin) return { state: "paired", name: null, credits: null, notice: "origin" };
  const token = await store.read();
  if (!token) return { state: "signedOut", name: null, credits: null, notice: null };
  const response = await call(appOrigin, "/api/extension/account", token, null);
  if (!response.ok) {
    const code = typeof response.code === "string" ? response.code : "response";
    if (code === "revoked" || code === "expired" || code === "signature" || code === "malformed") {
      await store.write(null);
      return { state: "signedOut", name: null, credits: null, notice: code };
    }
    return { state: "paired", name: null, credits: null, notice: code };
  }
  return {
    state: "paired",
    name: accountName(response.name),
    credits: creditsOf(response.credits),
    notice: null,
  };
}

export async function signOut(store) {
  await store.write(null);
  return { ok: true, state: "signedOut" };
}
