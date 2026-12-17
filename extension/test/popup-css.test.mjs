import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("the hidden attribute wins over the display of the popup forms", () => {
  const css = readFileSync(new URL("../popup.css", import.meta.url), "utf8");
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/);
  assert.match(css, /form\s*\{[^}]*display:\s*grid/);
});
