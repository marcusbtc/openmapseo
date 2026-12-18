import { call } from "./lib/api.mjs";
import { PUBLIC_KEY } from "./lib/public-key.mjs";
import { loadAccount, saveCode, signOut } from "./lib/account.mjs";
import { chromeStore } from "./lib/pairing.mjs";
import { KEYS } from "./lib/storage-keys.mjs";
import { remember } from "./lib/seen.mjs";

const ORIGIN = KEYS.origin;
const SEEN = KEYS.seen;
const PHOTOS = KEYS.photos;

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  dispatch(message).then(reply, () => reply({ ok: false, code: "internal" }));
  return true;
});

async function dispatch(message) {
  if (!message || typeof message !== "object") return { ok: false, code: "message" };
  const msg = message;
  const area = chrome.storage.local;
  const store = chromeStore(area);
  if (msg.kind === "save") {
    if (typeof msg.origin === "string") await area.set({ [ORIGIN]: msg.origin.replace(/\/+$/, "") });
    return saveCode(store, typeof msg.code === "string" ? msg.code : "", PUBLIC_KEY);
  }
  if (msg.kind === "sign-out") {
    const token = await store.read();
    const appOrigin = await readText(area, ORIGIN);
    if (token && appOrigin) await call(appOrigin, "/api/extension/revoke", token, {});
    return signOut(store);
  }
  if (msg.kind === "account") {
    const appOrigin = await readText(area, ORIGIN);
    const account = await loadAccount(store, appOrigin, PUBLIC_KEY, call);
    const seenItems = await readList(area);
    return { ...account, seen: seenItems, photosOn: await readFlag(area) };
  }
  if (msg.kind === "photos") return { ok: true, enabled: await readFlag(area) };
  if (msg.kind === "origin") {
    const token = await store.read();
    const appOrigin = await readText(area, ORIGIN);
    return token && appOrigin ? { ok: true, origin: appOrigin } : { ok: false, code: "signedOut" };
  }
  if (msg.kind === "set-photos") {
    await area.set({ [PHOTOS]: msg.enabled === true });
    return { ok: true, enabled: msg.enabled === true };
  }
  const token = await store.read();
  const appOrigin = await readText(area, ORIGIN);
  if (!token || !appOrigin) return { ok: false, code: "signedOut" };
  if (msg.kind === "profile" && msg.request && typeof msg.request === "object") {
    const response = await call(appOrigin, "/api/extension/profile", token, msg.request);
    if (response.ok === true && typeof response.name === "string") {
      await area.set({ [SEEN]: remember(await readList(area), response) });
    }
    return response;
  }
  if (msg.kind === "pre-analysis") {
    const response = await call(appOrigin, "/api/extension/pre-analysis", token, {
      placeId: typeof msg.placeId === "string" ? msg.placeId : "",
      depth: msg.depth === "full" ? "full" : "quick",
      hidePending: false,
    });
    if (typeof response.openUrl === "string" && response.openUrl.startsWith("/")) response.openUrl = `${appOrigin}${response.openUrl}`;
    return response;
  }
  if (msg.kind === "leads") {
    const response = await call(appOrigin, "/api/extension/leads", token, {
      search: typeof msg.search === "string" ? msg.search : null,
      items: Array.isArray(msg.items) ? msg.items : [],
    });
    if (typeof response.url === "string" && response.url.startsWith("/")) response.url = `${appOrigin}${response.url}`;
    return response;
  }
  if (msg.kind === "report") {
    return call(appOrigin, "/api/extension/report", token, {
      url: typeof msg.url === "string" ? msg.url : "",
      selector: typeof msg.selector === "string" ? msg.selector : "",
      message: typeof msg.message === "string" ? msg.message : "",
      version: chrome.runtime.getManifest().version,
    });
  }
  return { ok: false, code: "message" };
}

async function readText(area, key) {
  const pack = await area.get(key);
  const value = pack?.[key];
  return typeof value === "string" ? value : "";
}

async function readList(area) {
  const pack = await area.get(SEEN);
  const value = pack?.[SEEN];
  return Array.isArray(value) ? value : [];
}

async function readFlag(area) {
  const pack = await area.get(PHOTOS);
  return pack?.[PHOTOS] === true;
}
