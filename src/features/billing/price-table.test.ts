import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { listPrice, PRICE_ITEMS, regularPrice, type PriceItem } from "@/features/gbp/prices";

import { PRICE_TABLE, rowPrice } from "./price-table";

const NOT_CHARGED = "no run charges it yet";

const EXCLUDED: Partial<Record<PriceItem, string>> = {
  categoriasGradeReserva: NOT_CHARGED,
  completarCategorias: NOT_CHARGED,
  palavrasLocalAoVivo: NOT_CHARGED,
  palavrasVolume: NOT_CHARGED,
  cardFora: NOT_CHARGED,
  tendenciaStandard: NOT_CHARGED,
  tendenciaLive: NOT_CHARGED,
};

const src = fileURLToPath(new URL("../../", import.meta.url));
const root = path.join(src, "..");

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return entry.name === "generated" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const listed = new Set<PriceItem>(PRICE_TABLE.flatMap((row) => row.items));

describe("public price table", () => {
  it("lists every item with a price, or excludes it with a reason", () => {
    for (const item of PRICE_ITEMS) {
      if (regularPrice(item) === 0) continue;
      const reason = EXCLUDED[item];
      assert.ok(listed.has(item) || (reason && reason.trim()), `${item} is charged but is not on the pricing page`);
      assert.ok(!(listed.has(item) && reason), `${item} is both listed and excluded`);
    }
  });

  it("only excludes items that no run charges", () => {
    const owners = new Set([path.join(src, "features/gbp/prices.ts"), path.join(src, "features/account-api/price-names.ts")]);
    const code = sourceFiles(src)
      .filter((file) => !owners.has(file))
      .map((file) => readFileSync(file, "utf8"))
      .join("\n");
    for (const [item, reason] of Object.entries(EXCLUDED)) {
      if (reason !== NOT_CHARGED) continue;
      assert.doesNotMatch(code, new RegExp(`\\b${item}\\b`), `${item} is used in the code, so it must be on the pricing page`);
    }
  });

  it("covers the runs that were missing: domain, rankings, AI overview, protection and post drafts", () => {
    const ids = PRICE_TABLE.map((row) => row.id);
    for (const id of ["domain", "organic", "aiOverview", "protection", "protectionAuto", "postDraft"]) assert.ok(ids.includes(id as (typeof ids)[number]), id);
    assert.equal(new Set(ids).size, ids.length);
  });

  it("reads prices from the price list, with the launch discount", () => {
    const launch = new Date("2026-12-17T12:00:00Z");
    const domain = PRICE_TABLE.find((row) => row.id === "domain")!;
    assert.deepEqual(rowPrice(domain, launch), {
      list: listPrice("dominioVisao", 1, launch) + listPrice("dominioBacklinks", 1, launch),
      regular: regularPrice("dominioVisao") + regularPrice("dominioBacklinks"),
    });
    for (const row of PRICE_TABLE) {
      const price = rowPrice(row, launch);
      assert.ok(price.list <= price.regular, row.id);
    }
  });

  it("has a label for every row in the three languages", () => {
    for (const language of ["en", "pt-BR", "es"]) {
      const catalog = JSON.parse(readFileSync(path.join(root, "messages", `${language}.json`), "utf8")) as { site: { costs: Record<string, string> } };
      for (const row of PRICE_TABLE) assert.ok(catalog.site.costs[row.id]?.trim(), `${language} site.costs.${row.id}`);
    }
  });

  it("is the table the pricing page renders", () => {
    const page = readFileSync(path.join(src, "app/(site)/pricing/page.tsx"), "utf8");
    assert.match(page, /PRICE_TABLE\.map/);
    assert.match(page, /rowPrice\(row\)/);
    assert.doesNotMatch(page, /listPrice\(|regularPrice\(/);
  });
});
