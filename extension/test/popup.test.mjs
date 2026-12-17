import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { applyPopup, popupModel } from "../lib/popup-model.mjs";

test("the paired account shows the real name and balance", () => {
  const model = popupModel({ state: "paired", name: "Pet Shop do Lago", credits: 350 });
  assert.equal(model.account, "Pet Shop do Lago");
  assert.equal(model.credits, "350");
  assert.equal(model.store, "not yet");
  assert.equal(model.pairing, "Paired");
});

test("without pairing the account and balance show a dash", () => {
  const model = popupModel({ state: "signedOut" });
  assert.equal(model.account, "—");
  assert.equal(model.credits, "—");
  assert.equal(model.pairing, "Not paired");
  assert.equal(model.photosOn, false);
});

test("a name with an at sign does not show in the popup", () => {
  const model = popupModel({ state: "paired", name: "owner@example.com", credits: 10, seen: [{ name: "owner@example.com" }] });
  assert.equal(model.account, "—");
  assert.deepEqual(model.seen, []);
});

test("the popup writes the account and the balance", () => {
  const written = new Map();
  applyPopup((id, text) => written.set(id, text), { state: "paired", name: "Pet Shop do Lago", credits: 42 });
  assert.equal(written.get("account"), "Pet Shop do Lago");
  assert.equal(written.get("credits"), "42");
  assert.equal(written.get("popup_account"), "Account");
  assert.equal(written.get("pairing"), "Paired");
  assert.equal(written.get("store"), "not yet");
});

test("the popup HTML shows the English base", () => {
  const html = readFileSync(new URL("../popup.html", import.meta.url), "utf8");
  assert.match(html, /lang="en"/);
  assert.match(html, /id="account"[^>]*>—</);
  assert.match(html, /id="credits"[^>]*>—</);
  assert.match(html, /id="store"[^>]*>not yet</);
  assert.match(html, /Account/);
  assert.match(html, /Balance/);
  assert.match(html, /Chrome Web Store/);
  assert.match(html, /Not paired/);
  assert.match(html, /Sign in/);
  assert.match(html, /id="photos"/);
  assert.doesNotMatch(html, /#[fF]{2}[eE][0-9a-fA-F]{3}|#f8f7f4|#f5f0e6/);
});

test("the pairing form stays open while the app address does not answer", () => {
  assert.equal(popupModel({ state: "signedOut" }).pairOpen, true);
  assert.equal(popupModel({ state: "paired", name: "Pet Shop do Lago", credits: 350, notice: null }).pairOpen, false);
  assert.equal(popupModel({ state: "paired", name: null, credits: null, notice: "response" }).pairOpen, true);
});
