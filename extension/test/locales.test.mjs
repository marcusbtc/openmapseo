import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { EN_TEXTS } from "../lib/popup-model.mjs";

function catalogEntries(locale) {
  return JSON.parse(readFileSync(new URL(`../_locales/${locale}/messages.json`, import.meta.url), "utf8"));
}

test("en is the base and pt_BR and es repeat the same keys", () => {
  const en = catalogEntries("en");
  assert.deepEqual(en, EN_TEXTS);
  const keys = Object.keys(en).sort();
  for (const locale of ["pt_BR", "es"]) {
    const extra = catalogEntries(locale);
    assert.deepEqual(Object.keys(extra).sort(), keys);
    for (const key of keys) {
      assert.equal(typeof extra[key].message, "string");
      assert.ok(extra[key].message.length > 0);
    }
  }
  assert.equal(en.popup_store_status.message, "not yet");
  assert.equal(catalogEntries("pt_BR").popup_store_status.message, "ainda não");
  assert.equal(catalogEntries("es").popup_store_status.message, "aún no");
});
