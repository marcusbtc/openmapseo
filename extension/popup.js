import { call } from "./lib/api.mjs";
import { PUBLIC_KEY } from "./lib/public-key.mjs";
import { loadAccount, saveCode } from "./lib/account.mjs";
import { EN_TEXTS, applyPopup } from "./lib/popup-model.mjs";
import { chromeStore } from "./lib/pairing.mjs";
import { KEYS } from "./lib/storage-keys.mjs";

const ORIGIN = KEYS.origin;
const SEEN = KEYS.seen;
const PHOTOS = KEYS.photos;

function activeCatalog() {
  const catalogEntries = { ...EN_TEXTS };
  for (const key of Object.keys(EN_TEXTS)) {
    let text = "";
    try {
      text = chrome.i18n.getMessage(key);
    } catch {
      text = "";
    }
    catalogEntries[key] = { message: text || EN_TEXTS[key].message };
  }
  return catalogEntries;
}

function write(id, text) {
  const no = document.querySelector(`[data-i18n="${id}"]`) || document.querySelector(`#${id}`);
  if (no) no.textContent = text;
}

async function show() {
  const area = chrome.storage.local;
  const store = chromeStore(area);
  const originBundle = await area.get(ORIGIN);
  const appOrigin = typeof originBundle?.[ORIGIN] === "string" ? originBundle[ORIGIN] : "";
  const seenBundle = await area.get(SEEN);
  const photosBundle = await area.get(PHOTOS);
  const account = await loadAccount(store, appOrigin, PUBLIC_KEY, call);
  const model = applyPopup(write, {
    ...account,
    seen: Array.isArray(seenBundle?.[SEEN]) ? seenBundle[SEEN] : [],
    photosOn: photosBundle?.[PHOTOS] === true,
  }, activeCatalog());
  const form = document.querySelector("#pair-box");
  const signOut = document.querySelector("#sign-out");
  const badge = document.querySelector("#pairing");
  if (form instanceof HTMLElement) form.hidden = !model.pairOpen;
  if (badge instanceof HTMLElement) badge.classList.toggle("ok", account.state === "paired");
  if (signOut instanceof HTMLElement) signOut.hidden = account.state !== "paired";
  const photos = document.querySelector("#photos");
  if (photos instanceof HTMLInputElement) photos.checked = model.photosOn;
  const originInput = document.querySelector("#origin");
  if (originInput instanceof HTMLInputElement && appOrigin) originInput.value = appOrigin;
  const list = document.querySelector("#seen-list");
  const empty = document.querySelector("#empty");
  if (list) {
    while (list.firstChild) list.removeChild(list.firstChild);
    for (const name of model.seen) {
      const item = document.createElement("li");
      item.textContent = name;
      list.append(item);
    }
  }
  if (empty instanceof HTMLElement) empty.hidden = model.seen.length > 0;
  const error = document.querySelector("#error");
  if (error) error.textContent = account.notice ? activeCatalog().popup_origin_invalid.message : "";
}

document.querySelector("#parear")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = document.querySelector("#code");
  const appOrigin = document.querySelector("#origin");
  if (!(code instanceof HTMLInputElement) || !(appOrigin instanceof HTMLInputElement)) return;
  const stored = await saveCode(chromeStore(chrome.storage.local), code.value.trim(), PUBLIC_KEY);
  if (!stored.ok) {
    const error = document.querySelector("#error");
    if (error) error.textContent = activeCatalog().popup_origin_invalid.message;
    return;
  }
  await chrome.storage.local.set({ [ORIGIN]: appOrigin.value.trim().replace(/\/+$/, "") });
  await show();
});

document.querySelector("#sign-out")?.addEventListener("click", async () => {
  await chrome.runtime.sendMessage({ kind: "sign-out" });
  await show();
});

document.querySelector("#photos")?.addEventListener("change", async (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  await chrome.storage.local.set({ [PHOTOS]: target.checked === true });
});

document.querySelector("#problem")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const url = document.querySelector("#report-url");
  const selector = document.querySelector("#report-selector");
  const message = document.querySelector("#report-message");
  if (!(url instanceof HTMLInputElement) || !(selector instanceof HTMLInputElement) || !(message instanceof HTMLTextAreaElement)) return;
  await chrome.runtime.sendMessage({
    kind: "report",
    url: url.value.trim(),
    selector: selector.value.trim(),
    message: message.value.trim(),
  });
  message.value = "";
});

show();
