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
  [/scrollIntoView|scrollTo\s*\(|scrollBy\s*\(/, "automatic scrolling"],
  [/outerHTML|innerHTML/, "page HTML"],
  [/batchexecute|maps\/preview|maps\.googleapis|\/maps\/rpc/, "internal Google endpoint"],
  [/<all_urls>|chrome\.tabs|webRequest/, "broad access or tabs"],
  [/email|gmail/i, "Google account"],
  [/\.click\s*\(/, "automatic click"],
  [/window\.open\s*\(/, "opening a window"],
  [/\/photos\/|maps\/uv/, "opening a photo"],
];

test("the extension does not scroll, open photos, send HTML or call internal endpoints", () => {
  const paths = files(ROOT);
  for (const name of ["manifest.json", "popup.html", "content.js", "background.js", "lib/urls.mjs", "lib/api.mjs", "lib/page.mjs"]) {
    assert.ok(paths.some((path) => path.endsWith(name)), name);
  }
  const findings = [];
  for (const path of paths) {
    const text = readFileSync(path, "utf8");
    for (const [rule, reason] of BLOCKED) {
      if (new RegExp(rule).test(text)) findings.push(`${path}: ${reason}`);
    }
    const rel = path.slice(ROOT.length);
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
