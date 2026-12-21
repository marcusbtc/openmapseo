import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { PRICE_TABLE } from "@/features/billing/price-table";
import { CURRENT_PRICE, type PriceItem } from "@/features/gbp/prices";
import { readSchemaSource } from "@/platform/db/schema-files.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");
const markdownIn = (folder: string) => readdirSync(path.join(ROOT, folder)).filter((file) => file.endsWith(".md")).map((file) => path.join(folder, file));

const DOCS = [...markdownIn("."), ...markdownIn("docs")];
const ARCHITECTURE = read("docs/architecture.md");

const APP_PAGE = "/app/";
const REPO_FOLDERS = /^(?:src|prisma|scripts|messages|docs|site|extension|docker|public)\/[\w./()[\]-]+$/;
const BUILD_OUTPUT = ["src/generated/prisma", "prisma/schema.prisma", "site/dist"];

function section(text: string, heading: string): string {
  const start = text.indexOf(`${heading}\n`);
  assert.notEqual(start, -1, heading);
  const end = text.indexOf("\n## ", start + heading.length);
  return text.slice(start, end === -1 ? undefined : end);
}

function routes(file: string): string[] {
  return readdirSync(path.join(ROOT, "src/app"), { recursive: true, encoding: "utf8" })
    .filter((entry) => path.basename(entry) === file)
    .map((entry) => `/${path.dirname(entry)}`.replace(/\/\([^)]+\)/g, "").replace(/^\/\.$/, "") || "/");
}

const codeSpans = (text: string) => [...text.replace(/```[\s\S]*?```/g, "").matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);

describe("the architecture page", () => {
  const named = new Set(codeSpans(ARCHITECTURE));
  const covered = (route: string) => named.has(route) || (route.startsWith(APP_PAGE) && named.has(route.slice(APP_PAGE.length)));

  it("names every screen", () => {
    assert.deepEqual(routes("page.tsx").filter((route) => !covered(route)), []);
  });

  it("names every route handler", () => {
    assert.deepEqual(routes("route.ts").filter((route) => !covered(route)), []);
  });

  it("lists every model of the schema once, in its file", () => {
    const listed = [...section(ARCHITECTURE, "## Data").matchAll(/^\| `([\w-]+\.prisma)` \| [^|]+ \| ([^|]+) \|$/gm)].flatMap(([, file, models]) => {
      const source = read(`prisma/models/${file}`);
      return codeSpans(models).map((model) => {
        assert.match(source, new RegExp(`^model ${model} \\{`, "m"), `${model} in ${file}`);
        return model;
      });
    });
    const models = [...readSchemaSource(ROOT).matchAll(/^model (\w+) \{/gm)].map((match) => match[1]);
    assert.deepEqual(listed.sort(), models.sort());
  });

  it("shows the current price of every item the app sells", () => {
    const shown = new Map([...section(ARCHITECTURE, "## Credits").matchAll(/^\| [^|]+ \| `(\w+)` \| (\d+)/gm)].map((match) => [match[1], Number(match[2])]));
    for (const item of new Set(PRICE_TABLE.flatMap((row): readonly PriceItem[] => row.items))) assert.ok(shown.has(item), item);
    for (const [item, credits] of shown) {
      if (item !== "gradePonto") assert.equal(credits, CURRENT_PRICE[item as PriceItem], item);
    }
  });
});

describe("the docs", () => {
  for (const file of DOCS) {
    it(`${file} points at files that exist`, () => {
      const text = read(file);
      const links = [...text.matchAll(/\]\((?!https?:|mailto:|#|\/)([^)#\s]+)/g)].map((match) => path.join(path.dirname(file), match[1]));
      const paths = codeSpans(text).filter((span) => REPO_FOLDERS.test(span) && !BUILD_OUTPUT.some((output) => span.startsWith(output)));
      assert.deepEqual([...new Set([...links, ...paths])].filter((target) => !existsSync(path.join(ROOT, target))), []);
    });
  }

  it("DESIGN.md names only tokens that exist, with their current value", () => {
    const tokens = new Map([...read("src/ui/styles/tokens.css").matchAll(/^\s*(--[\w-]+):\s*([^;]+);/gm)].map((match) => [match[1], match[2]]));
    const resolved = (token: string): string | undefined => tokens.get(token)?.replace(/^var\((--[\w-]+)\)$/, (_value, name: string) => resolved(name) ?? "");
    const design = read("DESIGN.md");
    assert.deepEqual(codeSpans(design).filter((span) => /^--[\w-]+[\w]$/.test(span) && !tokens.has(span)), []);
    for (const [, token, value] of design.matchAll(/^\| `(--[\w-]+)` \| (?:[A-Z][\w ]*)?`(#[0-9a-f]{6}|[\d.]+(?:px|ms)?)`/gm)) {
      assert.equal(resolved(token), value, token);
    }
  });
});
