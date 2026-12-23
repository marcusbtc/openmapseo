import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const SKIP = new Set(["test", "node_modules", "sample", "script"]);

function files(dir) {
  const list = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) list.push(...files(path));
    else if (/\.(mjs|js|json|html|css)$/.test(name)) list.push(path);
  }
  return list;
}

const BLOCKED = [
  [/scrollIntoView|scrollTo\s*\(|scrollBy\s*\(|scrollTop\s*=[^=]/, "automatic scrolling"],
  [/outerHTML|innerHTML/, "page HTML"],
  [/batchexecute|maps\/preview|maps\.googleapis|\/maps\/rpc/, "internal Google endpoint"],
  [/<all_urls>|chrome\.tabs\.(?!create\b)|webRequest|chrome\.cookies/, "broad access or tabs"],
  [/email|gmail/i, "Google account"],
  [/\.click\s*\(/, "automatic click"],
  [/window\.open\s*\(/, "opening a window"],
  [/\/photos\/|maps\/uv/, "opening a photo"],
];

test("the extension does not scroll on its own, open photos, send HTML or call internal endpoints", () => {
  const paths = files(ROOT);
  for (const name of ["manifest.json", "popup.html", "content.js", "background.js", "lib/api.mjs", "lib/business.mjs", "lib/panel.mjs"]) {
    assert.ok(paths.some((path) => path.endsWith(name)), name);
  }
  const findings = [];
  for (const path of paths) {
    const text = readFileSync(path, "utf8");
    const rel = path.slice(ROOT.length);
    for (const [rule, reason] of BLOCKED) {
      if (new RegExp(rule).test(text)) findings.push(`${path}: ${reason}`);
    }
    if (rel !== "background.js" && text.includes("chrome.tabs")) findings.push(`${path}: a tab outside the background`);
    if (rel !== "lib/api.mjs" && /\bfetch\b/.test(text)) findings.push(`${path}: fetch outside the API`);
  }
  assert.deepEqual(findings, []);
  for (const size of [16, 32, 48, 128]) {
    assert.equal(existsSync(join(ROOT, "icons", `${size}.png`)), true, String(size));
  }
});
