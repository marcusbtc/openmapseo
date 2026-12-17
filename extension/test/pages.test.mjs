import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { allowedOrigins, allowedPages } from "../lib/pages.mjs";

const TLDS = ["com", "com.br", "com.py", "com.ar", "pt", "es", "com.mx"];

test("Search and Maps cover the seven domains, and the owner panel is business.google.com", () => {
  const pages = allowedPages();
  const expected = [];
  for (const tld of TLDS) {
    expected.push(`https://www.google.${tld}/search*`);
    expected.push(`https://www.google.${tld}/maps*`);
    expected.push(`https://maps.google.${tld}/*`);
  }
  expected.push("https://business.google.com/*");
  assert.deepEqual(pages, expected);
});

test("the MV3 manifest asks only for storage and activeTab and uses this page list", () => {
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.default_locale, "en");
  assert.equal(manifest.name, "__MSG_ext_name__");
  assert.equal(manifest.description, "__MSG_ext_description__");
  assert.equal(manifest.action.default_title, "__MSG_ext_name__");
  assert.deepEqual(manifest.permissions, ["storage", "activeTab"]);
  assert.deepEqual(manifest.host_permissions, allowedPages());
  assert.equal(manifest.action.default_popup, "popup.html");
  assert.equal(manifest.background.service_worker, "background.js");
  assert.equal(manifest.background.type, "module");
  assert.deepEqual(manifest.content_scripts[0].matches, allowedPages());
  assert.deepEqual(manifest.content_scripts[0].js, ["content.js"]);
  assert.deepEqual(manifest.web_accessible_resources[0].matches, allowedOrigins());
  assert.deepEqual(manifest.icons, {
    16: "icons/16.png",
    32: "icons/32.png",
    48: "icons/48.png",
    128: "icons/128.png",
  });
  for (const key of ["optional_permissions", "externally_connectable", "oauth2"]) {
    assert.equal(manifest[key], undefined, key);
  }
});

test("web accessible resources use only origins with the /* path, the only form Chrome accepts", () => {
  const expected = [];
  for (const tld of TLDS) {
    expected.push(`https://www.google.${tld}/*`);
    expected.push(`https://maps.google.${tld}/*`);
  }
  expected.push("https://business.google.com/*");
  assert.deepEqual(allowedOrigins(), expected);
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  for (const block of manifest.web_accessible_resources) {
    for (const defaultValue of block.matches) assert.match(defaultValue, /^https:\/\/[a-z.]+\/\*$/, defaultValue);
  }
});
