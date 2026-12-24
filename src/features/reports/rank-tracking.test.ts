import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { normalizeBrand } from "./brand/brand-base";
import { reportTranslator } from "./copy";
import { buildData, rankTrackingOf } from "./monthly/monthly";
import { buildEmail } from "./monthly/report-email";
import { readData, type CampaignRunInput, type ReportData, type ReportInput } from "./report-data";
import { reportStory } from "./shared-report/report-story";
import { reportPdf } from "./monthly/monthly-pdf";

const DAY = 86_400_000;
const at = (iso: string) => new Date(iso);

function run(keyword: string, iso: string, ranks: Array<number | null>, depth = 20): CampaignRunInput {
  return { keyword, readAt: at(iso), ranks, depth };
}

const END = at("2027-02-01T00:00:00Z");

const RUNS: CampaignRunInput[] = [
  run("bakery", "2027-01-28T10:00:00Z", [1, 2, 3, 8, null]),
  run("bakery", "2027-01-21T10:00:00Z", [2, 2, 3, 9, null]),
  run("bakery", "2026-12-30T10:00:00Z", [3, 5, 9, null, null]),
  run("bakery", "2026-12-20T10:00:00Z", [9, 9, 9, 9, 9]),
  run("Croissant", "2027-01-30T10:00:00Z", [1, 1, 1, 1]),
  run("croissant", "2027-01-26T10:00:00Z", [2, 2, 2, 2]),
  run("bakery", "2027-02-03T10:00:00Z", [1, 1, 1, 1, 1]),
];

describe("rank tracking in the monthly report", () => {
  it("lists every campaign keyword with the metrics of its latest run before the end of the month", () => {
    const tracking = rankTrackingOf(RUNS, ["bakery", "croissant", "sourdough"], END);
    assert.deepEqual(tracking.keywords.map((k) => k.keyword), ["bakery", "croissant", "sourdough"]);
    const bakery = tracking.keywords[0]!;
    assert.equal(bakery.latest?.readAt, "2027-01-28T10:00:00.000Z");
    assert.equal(bakery.latest?.arp, 3.5);
    assert.equal(bakery.latest?.atrp, 7);
    assert.equal(bakery.latest?.solv, 60);
    assert.equal(bakery.latest?.depth, 20);
    assert.deepEqual([bakery.latest?.best, bakery.latest?.worst, bakery.latest?.missing, bakery.latest?.total], [1, 8, 1, 5]);
    assert.equal(tracking.keywords[2]!.latest, null);
    assert.equal(tracking.keywords[2]!.previous, null);
  });

  it("compares with the run closest to 30 days earlier, never with a run of the same week", () => {
    const tracking = rankTrackingOf(RUNS, ["bakery", "croissant"], END);
    assert.equal(tracking.keywords[0]!.previous?.readAt, "2026-12-30T10:00:00.000Z");
    assert.equal(tracking.keywords[0]!.previous?.solv, 20);
    assert.equal(tracking.keywords[0]!.previous?.arp, 5.67);
    assert.equal(tracking.keywords[0]!.previous?.atrp, 11.8);
    assert.equal(tracking.keywords[1]!.previous, null);
  });

  it("matches campaign keywords without regard to case", () => {
    const tracking = rankTrackingOf(RUNS, ["Croissant"], END);
    assert.equal(tracking.keywords[0]!.keyword, "Croissant");
    assert.equal(tracking.keywords[0]!.latest?.readAt, "2027-01-30T10:00:00.000Z");
  });

  it("takes a run a few days short of 30 days when nothing is closer, as long as it is a week older", () => {
    const tracking = rankTrackingOf([run("a", "2027-01-30T00:00:00Z", [1]), run("a", "2027-01-20T00:00:00Z", [2]), run("a", "2027-01-25T00:00:00Z", [3])], ["a"], END);
    assert.equal(tracking.keywords[0]!.previous?.readAt, "2027-01-20T00:00:00.000Z");
    assert.ok(Date.parse(tracking.keywords[0]!.latest!.readAt) - Date.parse(tracking.keywords[0]!.previous!.readAt) >= 7 * DAY);
  });
});

const BASE: ReportInput = {
  periodo: "2027-01",
  agora: at("2027-02-02T12:00:00Z"),
  perfil: { name: "Bakery Bella", city: "Lisbon", category: null, site: null, ratingHundredths: null, reviewCount: null },
  readings: [],
  avaliacoes: null,
  postagens: null,
};

function textOf(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("latin1");
}

describe("rank tracking in what the client reads", () => {
  it("is built only when the profile has campaigns, so reports of profiles without campaigns stay as they were", () => {
    assert.equal("rankTracking" in buildData(BASE), false);
    const data = buildData({ ...BASE, campaigns: { keywords: ["bakery", "sourdough"], runs: RUNS } });
    assert.deepEqual(data.rankTracking?.keywords.map((k) => k.keyword), ["bakery", "sourdough"]);
  });

  it("is not added to a report saved before it existed", () => {
    const reread = readData(JSON.stringify(buildData(BASE))) as ReportData;
    assert.deepEqual(reportStory(reread, reportTranslator("en"), "en").searches, []);
  });

  it("shows each keyword with its share of the top 3, best first, and leaves out a keyword without a run", () => {
    const data = buildData({ ...BASE, campaigns: { keywords: ["bakery", "sourdough", "croissant"], runs: RUNS } });
    const { searches } = reportStory(data, reportTranslator("en"), "en");
    assert.deepEqual(
      searches.map(({ keyword, percent, before, change }) => ({ keyword, percent, before, change })),
      [
        { keyword: "croissant", percent: 100, before: null, change: { direction: "same", text: "First reading" } },
        { keyword: "bakery", percent: 60, before: 20, change: { direction: "up", text: "was 20%" } },
      ],
    );
  });

  it("shows a keyword once when the grid of the month already has it", () => {
    const data = { ...buildData({ ...BASE, campaigns: { keywords: ["Bakery"], runs: RUNS } }), grid: { keywords: [{ keyword: "bakery", size: 3, average: 2, inTop3: 9, total: 9, previous: null, readAt: "2027-01-29T10:00:00.000Z" }] } };
    assert.deepEqual(reportStory(data, reportTranslator("en"), "en").searches.map(({ keyword, percent }) => [keyword, percent]), [["bakery", 100]]);
  });

  it("keeps the comparison of a report saved when only the average of the reading before was stored", () => {
    const saved = (average: number, previous: number | null) => ({ ...buildData(BASE), grid: { keywords: [{ keyword: "bakery", size: 3, average, inTop3: 6, total: 9, previous, readAt: "2027-01-29T10:00:00.000Z" }] } });
    const changeOf = (average: number, previous: number | null, language: "en" | "pt-BR" = "en") => reportStory(saved(average, previous), reportTranslator(language), language).searches[0]!.change;
    assert.deepEqual(changeOf(3.2, 8.4), { direction: "up", text: "average position 3.2, was 8.4" });
    assert.deepEqual(changeOf(8.4, 3.2, "pt-BR"), { direction: "down", text: "posição média 8,4, antes era 3,2" });
    assert.deepEqual(changeOf(3.2, null), { direction: "same", text: "First reading" });
  });

  it("goes into the PDF and the monthly email", () => {
    const data = buildData({ ...BASE, campaigns: { keywords: ["bakery"], runs: RUNS } });
    const t = reportTranslator("en");
    const pdf = textOf(reportPdf(data, normalizeBrand({}, "Agency"), t, "en"));
    assert.ok(pdf.includes("bakery"), "pdf keyword");
    assert.ok(pdf.includes("60%"), "pdf share");
    const { html } = buildEmail(data, { name: "Agency", color: "#D1E231" }, { pagina: "https://app.example/report/x", pdf: "https://app.example/report/x/pdf" }, t, "en");
    assert.ok(html.includes("bakery"));
    assert.ok(html.includes("60%"));
  });
});
