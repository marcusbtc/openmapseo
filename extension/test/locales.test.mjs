import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const catalog = (locale) => JSON.parse(read(`_locales/${locale}/messages.json`));

test("the three languages have the same texts, and every text is used", () => {
  const keys = Object.keys(catalog("en")).sort();
  assert.deepEqual(readdirSync(new URL("../_locales", import.meta.url)).sort(), ["en", "es", "pt_BR"]);
  for (const locale of ["en", "pt_BR", "es"]) {
    const texts = catalog(locale);
    assert.deepEqual(Object.keys(texts).sort(), keys);
    for (const key of keys) assert.ok(texts[key].message.length > 0, `${locale} ${key}`);
    assert.match(texts.panel_credits.message, /\$COUNT\$/);
    assert.equal(texts.panel_credits.placeholders.count.content, "$1");
  }
  const code = ["manifest.json", "content.js", "popup.html", "popup.js"].map(read).join("\n");
  for (const key of keys) assert.ok(code.includes(key), key);
});
