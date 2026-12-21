import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(import.meta.dirname, "..");

test("the toll screen is gone and the credit line is English", () => {
  assert.equal(existsSync(path.join(root, "src/app/app/toll/page.tsx")), false);
  const bar = readFileSync(path.join(root, "src/ui/app/sidebar.tsx"), "utf8");
  const screen = readFileSync(path.join(root, "src/features/access/screen.tsx"), "utf8");
  assert.equal(bar.includes("/app/toll"), false);
  assert.equal(bar.includes("Pedágio"), false);
  assert.equal(screen.includes("Pedágio"), false);
  assert.doesNotMatch(screen, /thanks/);
  assert.doesNotMatch(screen, /Matheus Mongarde/);
  assert.doesNotMatch(screen, /matheusmongarde\/central/);
  assert.doesNotMatch(screen, / project/);
  assert.doesNotMatch(screen, /Rastro GBP|Calendário GBP|Reputação|Estratégia local/);
});

test("the Google Business client does not call the retired Q&A API", () => {
  const source = readFileSync(path.join(root, "src/platform/google-business/index.ts"), "utf8");
  const code = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.equal(code.includes("/questions"), false);
  assert.equal(code.includes("list_questions"), false);
});

test("the repository ships only the AGPL license", () => {
  assert.equal(existsSync(path.join(root, "LICENSE-MIT-UPSTREAM")), false);
  const license = readFileSync(path.join(root, "LICENSE"), "utf8");
  assert.match(license, /GNU AFFERO GENERAL PUBLIC LICENSE/);
  assert.doesNotMatch(readFileSync(path.join(root, "NOTICE"), "utf8"), /MIT/);
  assert.doesNotMatch(readFileSync(path.join(root, "README.md"), "utf8"), /Mongarde/);
});

test("the old OpenGBP name only survives where old data still needs it", () => {
  const allowed = [
    /^src\/features\/gbp\/prices(\.test)?\.ts$/,
    /^src\/features\/billing\/stripe\/(catalog|checkout|credit)(\.test)?\.ts$/,
    /^scripts\/prove-(stripe|week-1)\.mts$/,
    /^\.claude\/skills\/verify-credit-ledger\//,
    /^src\/platform\/db\/database-url\.test\.ts$/,
    /^src\/features\/extension\/label(\.test)?\.ts$/,
    /^\.env\.example$/,
    /^docs\/account-api\.md$/,
    /^src\/features\/account-api\/docs\.ts$/,
    /^README(\.pt|\.es)?\.md$/,
    /^src\/repo\.test\.ts$/,
    /(^|\/)package-lock\.json$/,
  ];
  const found = execFileSync("git", ["grep", "-il", "opengbp"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  assert.deepEqual(found.filter((file) => !allowed.some((rule) => rule.test(file))), []);
});

test("nothing points at the old central app anymore", () => {
  const found = execFileSync("git", ["grep", "-l", "/central"], { cwd: root, encoding: "utf8" }).split("\n").filter(Boolean);
  const capturedPages = /^extension\/test\/fixtures\/maps-list-[a-z-]+\.html$/;
  assert.deepEqual(found.filter((file) => !capturedPages.test(file) && !/^(src\/repo\.test\.ts|src\/platform\/db\/database-url\.test\.ts|README(\.pt|\.es)?\.md)$/.test(file)), []);
});

test("a failed schema push on deploy is reported and does not keep the app stopped", () => {
  const compose = readFileSync(path.join(root, "docker-compose.yml"), "utf8");
  const app = compose.slice(compose.indexOf("\n  sistema:"), compose.indexOf("\n  agenda:"));
  assert.match(app, /prepare:\n\s+condition: service_completed_successfully\n\s+required: false/);
  const prepare = compose.slice(compose.indexOf("\n  prepare:"), compose.indexOf("\n  sistema:"));
  assert.match(prepare, /node scripts\/db\.mjs --no-generate --check-build \|\| \{ node scripts\/report-failure\.mjs prepare '[^']+'; exit 1; \}/);
});
