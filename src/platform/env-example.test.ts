import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const FOLDERS = ["src", "scripts"];
const OUTSIDE = ["src/generated"];
const SOURCE = /\.(ts|tsx|mjs|cjs|js)$/;
const TEST = /\.test\.[a-z]+$/;

const HOSTED_ONLY = [
  "STRIPE_MODE",
  "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET",
  "STRIPE_FEE_PERCENT",
  "OPEN_SIGNUP",
  "RESEND_API_KEY",
  "EMAIL_FROM",
  "NEXT_PUBLIC_SITE_URL",
  "SENTRY_DSN",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_SALES_CHAT_ID",
  "PRIVACY_EMAIL",
  "DATAFORSEO_KEYWORDS_DAILY_LIMIT",
  "OAUTH_BASE_URL",
  "GOOGLE_SEARCH_CONSOLE",
  "APP_DIST",
];

const FROM_PLATFORM = new Set(["NODE_ENV", "NEXT_RUNTIME", "VERCEL", "pm_id"]);

const INDIRECT: Record<string, RegExp | null> = {
  "src/features/connections/oauth.ts": /\benv\("(\w+)"\)/g,
  "src/platform/db/database-url.mjs": /\benv\.(\w+)/g,
  "scripts/backup.mjs": null,
  "scripts/db.mjs": null,
  "scripts/setup.mjs": null,
  "scripts/site-baseline/browser.mjs": null,
  "scripts/start.mjs": null,
  "scripts/test.mjs": null,
};

const DIRECT = /process\.env(?:\.([A-Za-z_]\w*)|\[\s*["'](\w+)["']\s*\])/g;
const NO_NAME = /process\.env(?!\.[A-Za-z_]|\[\s*["'])/;

function sources(pasta: string): string[] {
  return readdirSync(path.join(ROOT, pasta), { withFileTypes: true }).flatMap((item) => {
    const routePath = `${pasta}/${item.name}`;
    if (item.isDirectory()) return OUTSIDE.includes(routePath) ? [] : sources(routePath);
    return SOURCE.test(item.name) && !TEST.test(item.name) ? [routePath] : [];
  });
}

function readItems(): { names: Map<string, string>; undeclared: string[] } {
  const names = new Map<string, string>();
  const undeclared: string[] = [];
  for (const file of FOLDERS.flatMap(sources)) {
    const text = readFileSync(path.join(ROOT, file), "utf8");
    const findings = [...text.matchAll(DIRECT)].map((m) => m[1] ?? m[2]);
    if (NO_NAME.test(text)) {
      if (!(file in INDIRECT)) undeclared.push(file);
      const rule = INDIRECT[file];
      if (rule) findings.push(...[...text.matchAll(rule)].map((m) => m[1]));
    }
    for (const name of findings) if (!names.has(name)) names.set(name, file);
  }
  return { names, undeclared };
}

function sample(): Map<string, string> {
  const rows = readFileSync(path.join(ROOT, ".env.example"), "utf8").split(/\r?\n/);
  return new Map(
    rows.flatMap((row) => {
      const m = row.match(/^([A-Za-z_]\w*)=(.*)$/);
      return m ? [[m[1], m[2].trim().replace(/^"(.*)"$/, "$1")] as [string, string]] : [];
    }),
  );
}

describe(".env.example", () => {
  it("lists every variable that src and scripts read", () => {
    const { names, undeclared } = readItems();
    assert.deepEqual(undeclared, [], "process.env sem nome ao lado: ponha o arquivo em INDIRETAS");
    const declared = new Set([...sample().keys(), ...HOSTED_ONLY]);
    const missingItems = [...names]
      .filter(([name]) => !FROM_PLATFORM.has(name) && !declared.has(name))
      .map(([name, file]) => `${name} (${file})`);
    assert.deepEqual(missingItems, [], "variável lida no código e ausente do .env.example");
  });

  it("finds the indirect reads it claims to find", () => {
    const { names } = readItems();
    for (const name of ["DATABASE_URL", "BETTER_AUTH_SECRET", "OPENMAPSEO_ADMINS", "OPENMAPSEO_EXTENSION_PRIVATE_KEY", "GOOGLE_OAUTH_CLIENT_SECRET"]) {
      assert.ok(names.has(name), name);
    }
  });

  it("keeps the hosted-only variables out of the self-host setup", () => {
    for (const file of [".env.example", "README.md", "README.pt.md", "README.es.md"]) {
      const text = readFileSync(path.join(ROOT, file), "utf8");
      for (const name of HOSTED_ONLY) assert.doesNotMatch(text, new RegExp(`\\b${name}\\b`), `${name} in ${file}`);
    }
  });

  it("carries no real value, only empty or the local default", () => {
    for (const [name, value] of sample()) {
      assert.match(value, /^$|^file:\.\/|^http:\/\/(localhost|127\.0\.0\.1):\d+$/, name);
    }
  });
});
