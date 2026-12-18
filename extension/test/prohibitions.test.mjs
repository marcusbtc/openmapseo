import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { clickAllowed, INITIAL_STATE, panelModel, reduce } from "../lib/panel.mjs";
import { EN_TEXTS } from "../lib/popup-model.mjs";
import { prepareQuestions } from "../lib/questions.mjs";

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
  [/<all_urls>|chrome\.tabs|webRequest/, "broad access or tabs"],
  [/email|gmail/i, "Google account"],
  [/\.click\s*\(/, "automatic click"],
  [/window\.open\s*\(/, "opening a window"],
  [/\/photos\/|maps\/uv/, "opening a photo"],
];

const ALLOWED = { "lib/maps-list.mjs": new Set(["automatic scrolling"]) };

test("the extension does not scroll on its own, open photos, send HTML or call internal endpoints", () => {
  const paths = files(ROOT);
  for (const name of ["manifest.json", "popup.html", "content.js", "background.js", "lib/urls.mjs", "lib/api.mjs", "lib/page.mjs"]) {
    assert.ok(paths.some((path) => path.endsWith(name)), name);
  }
  const findings = [];
  for (const path of paths) {
    const text = readFileSync(path, "utf8");
    const rel = path.slice(ROOT.length);
    for (const [rule, reason] of BLOCKED) {
      if (ALLOWED[rel]?.has(reason)) continue;
      if (new RegExp(rule).test(text)) findings.push(`${path}: ${reason}`);
    }
    if (rel !== "lib/api.mjs" && /\bfetch\s*\(/.test(text)) findings.push(`${path}: fetch outside the API`);
  }
  assert.deepEqual(findings, []);
  for (const size of [16, 32, 48, 128]) {
    assert.equal(existsSync(join(ROOT, "icons", `${size}.png`)), true, String(size));
  }
});

test("no button publishes or opens a photo", () => {
  const request = { kind: "owner", cid: "42", placeId: "ChIJpetshopdolago", latitude: -25.5, longitude: -54.5, invite: true, cards: [], questions: [{ id: "1", text: "Aceitam gatos?" }] };
  let state = reduce(INITIAL_STATE, { kind: "questions", questions: prepareQuestions(request.questions) });
  state = reduce(state, { kind: "publish" });
  state = reduce(state, { kind: "open-photo" });
  state = reduce(state, { kind: "scroll" });
  const model = panelModel(state, EN_TEXTS, request);
  const actions = model.buttons.map((button) => button.action);
  assert.equal(actions.includes("publish"), false);
  assert.equal(actions.includes("open-photo"), false);
  assert.equal(actions.includes("copy"), true);
  assert.equal(clickAllowed({ owner: "openmapseo", action: "publish" }), false);
  assert.equal(clickAllowed({ owner: "page", action: "copy" }), false);
  assert.equal(state.questions[0].action, "copy");
});

test("the result feed scrolls only after the person clicks Export list", () => {
  const content = readFileSync(join(ROOT, "content.js"), "utf8");
  const calls = [...content.matchAll(/\bcollect\(/g)];
  assert.equal(calls.length, 1);
  const branch = content.indexOf('button.action === "export"');
  assert.ok(branch > 0);
  const next = content.indexOf("button.action ===", branch + 1);
  assert.ok(calls[0].index > branch && (next < 0 || calls[0].index < next));
  const list = readFileSync(join(ROOT, "lib/maps-list.mjs"), "utf8");
  assert.equal([...list.matchAll(/scrollTop\s*=[^=]/g)].length, 1);
  assert.match(list, /export async function collect\(/);
});
