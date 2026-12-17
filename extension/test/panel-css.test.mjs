import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("long panel values (Feature ID, Place ID) wrap instead of scrolling sideways", () => {
  const css = readFileSync(new URL("../panel.css", import.meta.url), "utf8");
  assert.match(css, /\.og-panel dd\s*\{[^}]*overflow-wrap:\s*anywhere/);
});

test("only the rank badge enters the Google page, the rest of the panel stays in the shadow root", () => {
  const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));
  const injected = manifest.content_scripts.flatMap((script) => script.css ?? []);
  assert.deepEqual(injected, ["rank.css"]);
  for (const file of injected) {
    const css = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1].split(",").map((s) => s.trim()));
    assert.ok(selectors.length > 0);
    for (const selector of selectors) assert.match(selector, /^\.og-/);
  }
  const panel = readFileSync(new URL("../panel.css", import.meta.url), "utf8");
  assert.doesNotMatch(panel, /\.og-rank/);
});
