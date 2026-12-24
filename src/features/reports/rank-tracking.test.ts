import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { normalizeBrand } from "./brand-base";
import { reportTranslator } from "./copy";
import { buildData, rankTrackingOf } from "./monthly";
import { buildEmail } from "./report-email";
import { readData, type CampaignRunInput, type ReportData, type ReportInput } from "./report-data";
import { sections } from "./report-sections";
import { reportPdf } from "./monthly-pdf";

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

describe("the rank tracking section", () => {
  it("is built only when the profile has campaigns, so reports of profiles without campaigns stay as they were", () => {
    assert.equal("rankTracking" in buildData(BASE), false);
    const data = buildData({ ...BASE, campaigns: { keywords: ["bakery", "sourdough"], runs: RUNS } });
    assert.deepEqual(data.rankTracking?.keywords.map((k) => k.keyword), ["bakery", "sourdough"]);
  });

  it("is not added to a report saved before it existed", () => {
    const old = buildData(BASE);
    const reread = readData(JSON.stringify(old)) as ReportData;
    const t = reportTranslator("en");
    assert.ok(!sections(reread, t, "en").some((s) => s.id === "rankTracking"));
  });

  it("shows ARP, ATRP and SoLV with the change, the best and worst pins, and a keyword without a run, in every language", () => {
    const data = buildData({ ...BASE, campaigns: { keywords: ["bakery", "sourdough"], runs: RUNS } });
    const en = sections(data, reportTranslator("en"), "en").find((s) => s.id === "rankTracking")!;
    assert.equal(en.titulo, "Rank tracking");
    assert.equal(en.destaque, "60%");
    assert.deepEqual(en.linhas, [
      "“bakery”: ARP 3.5 · ATRP 7.0 · SoLV 60%.",
      "Against Dec 30, 2026: ARP better by 2.2, ATRP better by 4.8, SoLV up 40 points.",
      "Best pin #1, worst pin #8, 1 of 5 pins outside the top 20.",
      "“sourdough”: no run yet.",
      "Scheduled runs up to Jan 28, 2027.",
    ]);
    for (const language of ["pt-BR", "es"] as const) {
      const lines = sections(data, reportTranslator(language), language).find((s) => s.id === "rankTracking")!.linhas;
      assert.equal(lines.length, 5);
      assert.ok(lines[0]!.includes("ARP 3,5"), lines[0]);
      assert.ok(!lines.some((l) => /Against|no run yet|Best pin/.test(l)), lines.join(" | "));
    }
  });

  it("says when there is no earlier run to compare", () => {
    const data = buildData({ ...BASE, campaigns: { keywords: ["croissant"], runs: RUNS } });
    const lines = sections(data, reportTranslator("en"), "en").find((s) => s.id === "rankTracking")!.linhas;
    assert.equal(lines[1], "No run about 30 days earlier to compare.");
  });

  it("rounds a change the same way as the change chip on the share page", () => {
    const run = (readAt: string, atrp: number) => ({ readAt, arp: 3, atrp, solv: 50, depth: 20, total: 9, best: 1, worst: 8, missing: 0 });
    const data = { ...buildData(BASE), rankTracking: { keywords: [{ keyword: "a", latest: run("2027-01-28T10:00:00Z", 5.44), previous: run("2026-12-29T10:00:00Z", 9.89) }] } };
    const lines = sections(data, reportTranslator("en"), "en").find((s) => s.id === "rankTracking")!.linhas;
    assert.ok(lines[1]!.includes("ATRP better by 4.4"), lines[1]);
  });

  it("goes into the PDF and the monthly email", () => {
    const data = buildData({ ...BASE, campaigns: { keywords: ["bakery"], runs: RUNS } });
    const t = reportTranslator("en");
    const pdf = textOf(reportPdf(data, normalizeBrand({}, "Agency"), t, "en"));
    assert.ok(pdf.includes("(Rank tracking)"), "pdf title");
    assert.ok(pdf.includes("ARP 3.5"), "pdf metrics");
    const { html } = buildEmail(data, { name: "Agency", color: "#D1E231" }, { pagina: "https://app.example/report/x", pdf: "https://app.example/report/x/pdf" }, t, "en");
    assert.ok(html.includes("Rank tracking"));
    assert.ok(html.includes("ARP 3.5 · ATRP 7.0 · SoLV 60%"));
  });
});
