import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";

const root = new URL("../../../", import.meta.url);

const FILES = [
  "src/app/app/connections/page.tsx",
  "src/features/connections/content.tsx",
  "src/features/connections/panel.tsx",
  "src/features/account-api/panel.tsx",
  "src/features/account-api/connect-card.tsx",
  "src/features/account-api/copy-button.tsx",
  "src/app/app/account/page.tsx",
  "src/features/account/tabs.tsx",
  "src/features/account/forms.tsx",
  "src/app/app/settings/page.tsx",
  "src/features/settings/settings-form.tsx",
  "src/features/settings/integration-form.tsx",
  "src/features/settings/ai-connection.tsx",
  "src/features/settings/integration-catalog.ts",
];

function read(path: string): string {
  return readFileSync(new URL(path, root), "utf8");
}

function withoutComment(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

function visible(src: string): string {
  const without = withoutComment(src);
  const chunks: string[] = [];
  for (const m of without.matchAll(/(["'`])((?:\\.|(?!\1).)*)\1/g)) {
    const text = m[2];
    if (text.startsWith("@/") || text.startsWith("./") || text.startsWith("../") || text.startsWith("http")) continue;
    chunks.push(text);
  }
  for (const m of without.matchAll(/>([^<{]+)</g)) {
    const text = m[1].trim();
    if (text) chunks.push(text);
  }
  return chunks.join("\n");
}

const PORTUGUESE = /[áàâãéêíóôõúçÁÀÂÃÉÊÍÓÔÕÚÇ]|\b(minha conta|linha do tempo|cronograma|senha|salvando|salvar|nenhum|nenhuma|você|não)\b/i;

function appPages(dir = "src/app/app"): string[] {
  const abs = new URL(dir + "/", root);
  const output: string[] = [];
  for (const name of readdirSync(abs)) {
    const rel = `${dir}/${name}`;
    const st = statSync(new URL(rel, root));
    if (st.isDirectory()) output.push(...appPages(rel));
    else if (name === "page.tsx") output.push(rel);
  }
  return output;
}

function texts(value: unknown, acc: string[] = []): string[] {
  if (typeof value === "string") acc.push(value);
  else if (value && typeof value === "object") for (const item of Object.values(value)) texts(item, acc);
  return acc;
}

describe("signed-in screens", () => {
  it("gives each page the title <Screen> · Open Map SEO", () => {
    const layout = read("src/app/app/layout.tsx");
    assert.equal(/title:\s*"Open Map SEO"/.test(layout), false);
    assert.equal(/template:\s*"%s · Open Map SEO"/.test(layout), true);
    const without = appPages().filter((file) => !/screenTitle\(/.test(read(file)));
    assert.deepEqual(without, []);
  });

  it("leaves no Portuguese on the EN route of these screens", () => {
    const leftovers = FILES.flatMap((file) => (PORTUGUESE.test(visible(read(file))) ? [file] : []));
    assert.deepEqual(leftovers, []);
    const catalogo = texts((en as { app?: { telas?: unknown } }).app?.telas);
    assert.ok(catalogo.length > 0);
    const pt = catalogo.filter((row) => PORTUGUESE.test(row));
    assert.deepEqual(pt, []);
  });
});
