import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { SERVER } from "../lib/config.mjs";
import { allowedOrigins, allowedPages } from "../lib/pages.mjs";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

test("the extension runs on Search and Maps of the seven Google domains and nowhere else", () => {
  assert.equal(allowedPages().length, 21);
  assert.deepEqual(manifest.content_scripts.flatMap((script) => script.matches), allowedPages());
  assert.deepEqual(manifest.web_accessible_resources.flatMap((entry) => entry.matches), allowedOrigins());
});

test("it asks Chrome for nothing but the app address", () => {
  assert.equal(manifest.permissions, undefined);
  assert.equal(manifest.optional_permissions, undefined);
  assert.deepEqual(manifest.host_permissions, [`${SERVER.origin}/*`]);
});
