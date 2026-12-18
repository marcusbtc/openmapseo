import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { MONTHLY_PLANS } from "@/features/billing/offer";
import { PRICE_ITEMS } from "@/features/gbp/prices";

import { creditsCsv, LABEL_KEYS, labelKey, monthRange, monthsBetween, profileOfReference, readCreditFilter, storedTypes } from "./model";

const en = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as { app: { credits: { item: Record<string, string>; type: Record<string, string> } } };

describe("credit movement labels", () => {
  it("names every priced item, a monthly plan, pay as you go, an adjustment and a payment reversal", () => {
    for (const item of PRICE_ITEMS) assert.notEqual(labelKey("gasto", item), "other", item);
    assert.equal(labelKey("gasto", "gradePonto"), "gridPoint");
    assert.equal(labelKey("reembolso", "motor:avaliacoes"), "reviewsAnalysis");
    assert.equal(labelKey("recarga", MONTHLY_PLANS[0]!.id), "monthlyPlan");
    assert.equal(labelKey("recarga", "payg"), "payAsYouGo");
    assert.equal(labelKey("recarga", "old-pack"), "creditPack");
    assert.equal(labelKey("ajuste", "anything"), "adjustment");
    assert.equal(labelKey("reversal", "stripe_refund"), "stripe_refund");
    assert.equal(labelKey("gasto", "mystery"), "other");
  });

  it("has an English text for every label and every type", () => {
    for (const key of LABEL_KEYS) assert.ok(en.app.credits.item[key], `app.credits.item.${key}`);
    for (const type of ["spend", "refund", "top_up", "adjustment", "payment_reversal", "other"]) assert.ok(en.app.credits.type[type], `app.credits.type.${type}`);
  });
});

describe("credit history filters", () => {
  it("reads the type, the month, the page and a valid time zone, and drops anything else", () => {
    assert.deepEqual(readCreditFilter({ type: "spend", month: "2027-01", page: "2", tz: "Europe/Lisbon" }), { type: "spend", month: "2027-01", page: 2, timeZone: "Europe/Lisbon" });
    assert.deepEqual(readCreditFilter({ type: "nope", month: "2027-13", page: "-1", tz: "Mars/Base" }), { type: null, month: null, page: 1, timeZone: "America/Sao_Paulo" });
    assert.deepEqual(readCreditFilter({ type: ["refund", "spend"] }), { type: "refund", month: null, page: 1, timeZone: "America/Sao_Paulo" });
  });

  it("maps a type to the stored values, with other as everything unknown", () => {
    assert.deepEqual(storedTypes("spend"), { in: ["gasto"] });
    assert.deepEqual(storedTypes("top_up"), { in: ["recarga"] });
    assert.deepEqual(storedTypes("payment_reversal"), { in: ["reversal"] });
    assert.deepEqual(storedTypes("other"), { notIn: ["gasto", "reembolso", "recarga", "ajuste", "reversal"] });
  });

  it("bounds a month at local midnight in the user's time zone", () => {
    assert.deepEqual(monthRange("2027-01", "UTC"), { from: new Date("2027-01-01T00:00:00Z"), to: new Date("2027-02-01T00:00:00Z") });
    assert.deepEqual(monthRange("2027-01", "America/Sao_Paulo"), { from: new Date("2027-01-01T03:00:00Z"), to: new Date("2027-02-01T03:00:00Z") });
    assert.deepEqual(monthRange("2027-03", "Europe/Lisbon"), { from: new Date("2027-03-01T00:00:00Z"), to: new Date("2027-03-31T23:00:00Z") });
    assert.deepEqual(monthRange("2026-12", "Asia/Tokyo"), { from: new Date("2026-11-30T15:00:00Z"), to: new Date("2026-12-31T15:00:00Z") });
  });

  it("lists the months from the first movement to now, newest first, in the user's time zone", () => {
    assert.deepEqual(monthsBetween(new Date("2026-10-31T23:30:00Z"), new Date("2027-01-05T00:00:00Z"), "UTC"), ["2027-01", "2026-12", "2026-11", "2026-10"]);
    assert.deepEqual(monthsBetween(new Date("2026-10-31T23:30:00Z"), new Date("2027-01-05T00:00:00Z"), "Asia/Tokyo"), ["2027-01", "2026-12", "2026-11"]);
    assert.deepEqual(monthsBetween(null, new Date("2027-01-05T00:00:00Z"), "UTC"), []);
  });
});

describe("the profile of a movement", () => {
  const ids = new Set(["cmprofile1", "cmprofile2"]);
  it("finds a profile id written in the reference", () => {
    assert.equal(profileOfReference("grade:cmprofile2:run-7:1", ids), "cmprofile2");
    assert.equal(profileOfReference("reembolso:grade:cmprofile1:run-7:1", ids), "cmprofile1");
    assert.equal(profileOfReference("protection:cmprofile1:2027-01-01T00:00:00.000Z", ids), "cmprofile1");
    assert.equal(profileOfReference("citacoes:cmprofile2|key", ids), "cmprofile2");
  });

  it("leaves it empty when the reference names no profile of the account", () => {
    assert.equal(profileOfReference("recarga:topup1", ids), null);
    assert.equal(profileOfReference("motor:avaliacoes:place:abc", ids), null);
  });
});

describe("credit history CSV", () => {
  it("writes one row per movement with the date in the user's time zone and quotes text that needs it", () => {
    const csv = creditsCsv(
      [
        { at: new Date("2027-01-10T15:04:05Z"), type: "spend", typeLabel: "Spent", what: "Rank grid point", profile: "Bakery, \"Centro\"", credits: -12, balanceAfter: 88 },
        { at: new Date("2027-01-01T03:00:00Z"), type: "top_up", typeLabel: "Added", what: "Pay as you go", profile: null, credits: 100, balanceAfter: 100 },
      ],
      { date: "Date", type: "Type", what: "What", profile: "Profile", credits: "Credits", balanceAfter: "Balance after", typeCode: "Type code" },
      "America/Sao_Paulo",
    );
    assert.equal(
      csv,
      [
        "Date,Type,What,Profile,Credits,Balance after,Type code",
        '2027-01-10T12:04:05-03:00,Spent,Rank grid point,"Bakery, ""Centro""",-12,88,spend',
        "2027-01-01T00:00:00-03:00,Added,Pay as you go,,100,100,top_up",
        "",
      ].join("\r\n"),
    );
  });

  it("neutralises a cell a spreadsheet would run as a formula", () => {
    const csv = creditsCsv([{ at: new Date("2027-01-10T15:04:05Z"), type: "spend", typeLabel: "=Spent", what: "x", profile: "=HYPERLINK(1)", credits: -1, balanceAfter: 0 }], { date: "D", type: "T", what: "W", profile: "P", credits: "C", balanceAfter: "B", typeCode: "K" }, "UTC");
    assert.ok(csv.includes(",'=HYPERLINK(1),"), csv);
    assert.ok(csv.includes(",'=Spent,"), csv);
  });
});
