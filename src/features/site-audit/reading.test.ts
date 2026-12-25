import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AuditResult, ShopAudit } from "./analyze";
import { auditSide } from "./reading";
import type { LatestAudit } from "./run";

const ADDRESS = "1 Sample St, Austin";
const shop: ShopAudit = { score: 70, checks: [{ id: "breadcrumb", state: "falta", detail: "breadcrumbMissing" }], products: 1, sample: { url: "https://corner.example/bread", name: "Bread", price: null, currency: null, inStock: null } };

function checked(store?: ShopAudit | null): LatestAudit {
  const at = new Date("2026-12-20T15:00:00Z");
  const result: AuditResult = { site: "https://corner.example/", score: 40, checks: [{ id: "map", state: "falta", detail: "mapMissing" }], pages: [], speed: null, indexed: null, toFix: 1, shop: store };
  return { at, result, previousScore: null, history: [{ at, score: 40 }], shopHistory: store ? [{ at, score: store.score }] : [] };
}

describe("site audit: the side that opens and what it has", () => {
  it("asks for the first check on the local side, whatever the address of the page says", () => {
    for (const asked of [undefined, "local", "shop"]) assert.deepEqual(auditSide(null, asked, null), { kind: "first", view: "local", latest: null, reading: null });
  });

  it("reads each side with its own score, fixes and history", () => {
    const latest = checked(shop);
    for (const [asked, view, score, fix] of [["local", "local", 40, "map"], [undefined, "local", 40, "map"], ["shop", "shop", 70, "breadcrumb"]] as const) {
      const side = auditSide(latest, asked, ADDRESS);
      assert.deepEqual([side.kind, side.view, side.latest], ["read", view, latest]);
      assert.deepEqual([side.reading?.score, side.reading?.fixes.map(({ check }) => check.id), side.reading?.history.map((point) => point.score)], [score, [fix], [score]]);
    }
  });

  it("opens the store of a business without an address, but not a store that is not there", () => {
    assert.deepEqual([auditSide(checked(shop), undefined, null).view, auditSide(checked(shop), undefined, " ").view], ["shop", "shop"]);
    assert.deepEqual([auditSide(checked(null), undefined, null).view, auditSide(checked(), undefined, null).view], ["local", "local"]);
  });

  it("tells a site that sells nothing from one checked before the audit looked at products", () => {
    assert.deepEqual(auditSide(checked(null), "shop", ADDRESS), { kind: "shopNone", view: "shop", latest: checked(null), reading: null });
    assert.deepEqual(auditSide(checked(), "shop", ADDRESS), { kind: "shopFirst", view: "shop", latest: checked(), reading: null });
  });
});
