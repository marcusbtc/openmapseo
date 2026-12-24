import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { creditUsage, USAGE_DAYS, type UsageMovement } from "./usage";

const NOW = new Date("2027-02-10T12:00:00Z");
const move = (type: string, credits: number, item: string, reference: string, at: string): UsageMovement => ({ type, credits, item, reference, createdAt: new Date(at) });

describe("credit usage of the last 30 days", () => {
  it("adds the spending per day and per item, and leaves top-ups and adjustments out", () => {
    const usage = creditUsage(
      [
        move("recarga", 500, "payg", "recarga:1", "2027-02-01T12:00:00Z"),
        move("ajuste", -7, "ajuste", "ajuste:1", "2027-02-01T12:00:00Z"),
        move("gasto", -49, "gradePonto", "grade:a", "2027-02-10T10:00:00Z"),
        move("gasto", -9, "gradePonto", "grade:b", "2027-02-10T11:00:00Z"),
        move("gasto", -3, "saude", "saude:a", "2027-02-08T10:00:00Z"),
      ],
      NOW,
      "UTC",
    );
    assert.equal(usage.total, 61);
    assert.equal(usage.days.length, USAGE_DAYS);
    assert.deepEqual(usage.days.at(-1), { day: "2027-02-10", credits: 58 });
    assert.deepEqual(usage.days.at(-3), { day: "2027-02-08", credits: 3 });
    assert.deepEqual(usage.items, [{ label: "gridPoint", credits: 58 }, { label: "health", credits: 3 }]);
    assert.equal(usage.otherItems, 0);
  });

  it("takes a refund off the day and the item of its charge", () => {
    const usage = creditUsage(
      [
        move("gasto", -12, "gradePonto", "grade:a", "2027-02-05T10:00:00Z"),
        move("reembolso", 4, "gradePonto", "reembolso:grade:a", "2027-02-07T10:00:00Z"),
        move("gasto", -5, "saude", "saude:a", "2027-02-06T10:00:00Z"),
        move("reembolso", 5, "saude", "reembolso-gravar:saude:a", "2027-02-06T10:01:00Z"),
        move("reembolso", 30, "leads", "reembolso:leads:old", "2027-02-06T10:01:00Z"),
      ],
      NOW,
      "UTC",
    );
    assert.equal(usage.total, 8);
    assert.deepEqual(usage.days.filter((d) => d.credits > 0), [{ day: "2027-02-05", credits: 8 }]);
    assert.deepEqual(usage.items, [{ label: "gridPoint", credits: 8 }]);
  });

  it("cuts days in the time zone it is given and drops what came before the window", () => {
    const rows = [move("gasto", -2, "saude", "saude:late", "2027-02-10T02:00:00Z"), move("gasto", -9, "saude", "saude:old", "2027-01-11T12:00:00Z")];
    assert.deepEqual(creditUsage(rows, NOW, "America/Sao_Paulo").days.filter((d) => d.credits > 0), [{ day: "2027-02-09", credits: 2 }]);
  });

  it("folds the smaller items together only when there is more than one to fold", () => {
    const items = ["gradePonto", "saude", "leads", "posts", "citacoes"];
    const rows = items.map((item, i) => move("gasto", -(50 - i * 10), item, `r:${i}`, "2027-02-09T12:00:00Z"));
    assert.equal(creditUsage(rows.slice(0, 4), NOW, "UTC").items.length, 4);
    const all = creditUsage(rows, NOW, "UTC");
    assert.equal(all.items.length, 3);
    assert.equal(all.otherItems, 30);
    assert.equal(all.items.reduce((sum, item) => sum + item.credits, all.otherItems), all.total);
  });
});
