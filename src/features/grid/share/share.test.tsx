import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { ClientBrand } from "@/features/reports/brand/brand-base";
import { localizedRoute } from "@/platform/i18n/locale-route";
import { isShareToken, newShareToken } from "@/features/reports/shared-report/share-token";

import en from "../../../../messages/en.json";
import es from "../../../../messages/es.json";
import ptBR from "../../../../messages/pt-BR.json";

import { GridScreen } from "../grid-screen";
import { readingView, gridView } from "../grid-view";
import { gridPoints, gridSize, gridSummary, top3Percent, type GridLevel, type GridPoint } from "../model";
import { createShare, gridLinks, ownerPdfPath, resolveShare, revokeShare, type ShareRepo } from "./share-links";
import { SHARE_TEXT_KEYS, shareView, type ShareTexts } from "./share-model";
import { GridSharePage } from "./share-page";
import { gridPdf, pdfFileName } from "./share-pdf";

function memoryRepo(rows: Record<string, { accountId: string; token: string | null }>): ShareRepo {
  return {
    async tokenOf(accountId, gridId) {
      const row = rows[gridId];
      return row && row.accountId === accountId ? { token: row.token } : null;
    },
    async store(accountId, gridId, token) {
      const row = rows[gridId];
      if (row && row.accountId === accountId) row.token = token;
    },
    async gridIdOf(token) {
      return Object.entries(rows).find(([, row]) => row.token === token)?.[0] ?? null;
    },
  };
}

const TEXTS = Object.fromEntries(SHARE_TEXT_KEYS.map((key) => [key, (en.app.gridShare as Record<string, string>)[key]])) as ShareTexts;
const AGENCY: ClientBrand = { name: "Pin Agency", color: "#7A1FA2", logoUrl: "https://pin.example/logo.png", footer: "Pin Agency · pin.example", showProduct: true };
const SIZE = gridSize(3)!;
const CENTER = { latitude: -23.55, longitude: -46.63 };

function reading(ranks: Array<number | null>, competitors: Array<{ name: string; ranks: Array<number | null> }> = [], level?: GridLevel) {
  const points: GridPoint[] = gridPoints(CENTER, SIZE).map((point, index) => ({ ...point, rank: ranks[index] ?? null }));
  return readingView({
    name: "Padaria do Largo",
    reading: {
      palavra: "padaria",
      size: SIZE,
      level,
      pontos: points,
      concorrentes: competitors.map((c, index) => ({ key: `c${index}`, name: c.name, category: "Bakery", rating: null, reviews: null, ranks: c.ranks })),
      lidaEm: new Date("2026-12-10T15:00:00Z"),
    },
  });
}

const MIXED = [1, 2, 3, 4, 8, 12, null, 5, 20];

function pdfText(pdf: Uint8Array): string {
  const raw = Buffer.from(pdf).toString("latin1");
  return [...raw.matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map((match) => match[1]!.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8))).replace(/\\(.)/g, "$1")).join("\n");
}

describe("top 3 share", () => {
  it("is the rounded percentage of pins in the top 3", () => {
    assert.equal(top3Percent(3, 9), 33);
    assert.equal(top3Percent(9, 9), 100);
    assert.equal(top3Percent(1, 3), 33);
    assert.equal(top3Percent(2, 3), 67);
    assert.equal(top3Percent(1, 225), 0);
    assert.equal(top3Percent(0, 49), 0);
  });

  it("is zero for a grid with no pins and never leaves 0 to 100", () => {
    assert.equal(top3Percent(0, 0), 0);
    assert.equal(top3Percent(5, 0), 0);
    assert.equal(top3Percent(-1, 9), 0);
    assert.equal(top3Percent(12, 9), 100);
    assert.equal(top3Percent(Number.NaN, 9), 0);
  });

  it("the grid summary carries the percentage next to the count", () => {
    const summary = gridSummary(reading(MIXED).points, 3);
    assert.equal(summary.noTopo3, 3);
    assert.equal(summary.total, 9);
    assert.equal(summary.top3Percent, 33);
    assert.equal(gridSummary([], 3).top3Percent, 0);
  });

  it("the grid screen shows the percentage with the count, in the summary and in the table", () => {
    const html = renderToStaticMarkup(<GridScreen view={reading(MIXED)} />);
    assert.match(html, /data-grid="top3-share"[^]*?33%[^]*?3 of 9 pins/);
    assert.match(html, /3<span class="gr-muted">\/9<\/span> <span class="gr-pct">33%<\/span>/);
    const sample = renderToStaticMarkup(<GridScreen view={gridView({})} />);
    assert.match(sample, /data-grid="top3-share"/);
  });

  it("every language has the share texts and the screen texts", () => {
    for (const messages of [en, ptBR, es]) {
      for (const key of SHARE_TEXT_KEYS) assert.ok((messages.app.gridShare as Record<string, string>)[key], key);
      assert.ok(messages.app.grid.top3Share);
      assert.match(messages.app.grid.top3Count, /\{top3\}.*\{total\}/);
      assert.match(messages.clientReport.story.leadPlace, /\{pct\}%/);
    }
  });
});

describe("grid share link", () => {
  it("creates an unguessable token once and keeps it on the second call", async () => {
    const rows = { g1: { accountId: "a1", token: null as string | null } };
    const repo = memoryRepo(rows);
    const token = await createShare(repo, "a1", "g1");
    assert.ok(token && isShareToken(token));
    assert.equal(Buffer.from(token, "base64url").length, 24);
    assert.equal(await createShare(repo, "a1", "g1"), token);
    assert.equal(await resolveShare(repo, token), "g1");
    assert.notEqual(newShareToken(), newShareToken());
  });

  it("does not create or revoke a link for a grid of another account", async () => {
    const rows = { g1: { accountId: "a1", token: null as string | null } };
    const repo = memoryRepo(rows);
    assert.equal(await createShare(repo, "a2", "g1"), null);
    assert.equal(await createShare(repo, "a1", "nope"), null);
    const token = await createShare(repo, "a1", "g1");
    assert.equal(await revokeShare(repo, "a2", "g1"), false);
    assert.equal(rows.g1.token, token);
  });

  it("a revoked token resolves to nothing, and a new link has a new token", async () => {
    const rows = { g1: { accountId: "a1", token: null as string | null } };
    const repo = memoryRepo(rows);
    const first = await createShare(repo, "a1", "g1");
    assert.equal(await revokeShare(repo, "a1", "g1"), true);
    assert.equal(await resolveShare(repo, first), null);
    assert.equal(await revokeShare(repo, "a1", "g1"), true);
    const second = await createShare(repo, "a1", "g1");
    assert.ok(second && second !== first);
    assert.equal(await resolveShare(repo, first), null);
    assert.equal(await resolveShare(repo, second), "g1");
  });

  it("an unknown or malformed token resolves to nothing without a lookup", async () => {
    let lookups = 0;
    const repo: ShareRepo = { ...memoryRepo({}), gridIdOf: async () => ((lookups += 1), null) };
    for (const bad of ["", "short", "a".repeat(65), "../../etc/passwd-aaaaaaaaaaaa", "has space aaaaaaaaaaaaaaaaaaaa", null, undefined, 42]) assert.equal(await resolveShare(repo, bad), null);
    assert.equal(lookups, 0);
    assert.equal(await resolveShare(repo, newShareToken()), null);
    assert.equal(lookups, 1);
  });

  it("builds the public page and PDF addresses, outside the localized site routes", () => {
    assert.deepEqual(gridLinks("https://app.example", "tok_en-1"), { page: "https://app.example/grid/tok_en-1", pdf: "https://app.example/grid/tok_en-1/pdf" });
    assert.equal(ownerPdfPath("abc"), "/app/grid/abc/pdf");
    assert.equal(localizedRoute("/grid/abc"), false);
    assert.equal(localizedRoute("/grid/abc/pdf"), false);
  });
});

describe("grid share view", () => {
  it("lists only the businesses with a better nearby average, best first", () => {
    const vista = reading(MIXED, [
      { name: "Padaria Central", ranks: [1, 1, 1, 1, 1, 1, 1, 1, 1] },
      { name: "Pao Quente", ranks: [2, 2, 2, 2, 2, 2, 2, 2, 2] },
      { name: "Longe Demais", ranks: [null, null, null, null, 20, null, null, null, null] },
    ]);
    const view = shareView(vista);
    assert.deepEqual(view.ahead.map((row) => row.name), ["Padaria Central", "Pao Quente"]);
    assert.equal(view.ahead[0]!.top3Percent, 100);
    assert.equal(view.top3Percent, 33);
    assert.equal(view.inTop3, 3);
    assert.equal(view.total, 9);
    assert.equal(shareView(reading([1, 1, 1, 1, 1, 1, 1, 1, 1])).ahead.length, 0);
  });

  it("the public page shows the map, the numbers and the brand, and nothing of the app", () => {
    const vista = reading(MIXED, [{ name: "Padaria Central", ranks: [1, 1, 1, 1, 1, 1, 1, 1, 1] }]);
    const html = renderToStaticMarkup(<GridSharePage view={vista} brand={AGENCY} texts={TEXTS} lang="en" pdfHref="/grid/tok/pdf" />);
    assert.equal((html.match(/class="cx-grid-dot"/g) ?? []).length, 9);
    assert.match(html, /https:\/\/tile\.openstreetmap\.org\//);
    assert.match(html, /Padaria do Largo/);
    assert.match(html, /“padaria” on a 3×3 grid/);
    assert.match(html, /December 10, 2026/);
    assert.match(html, /data-share="top3">33<span class="rp-kpi-suffix">%<\/span>/);
    assert.match(html, /Share of local voice: in the top 3 at 3 of 9 pins/);
    assert.match(html, /data-share="average">8\.4</);
    assert.match(html, /Padaria Central/);
    assert.match(html, /src="https:\/\/pin\.example\/logo\.png" alt="Pin Agency"/);
    assert.match(html, /--rp-accent:#7A1FA2/);
    assert.match(html, /Prepared by Pin Agency/);
    assert.match(html, /href="\/grid\/tok\/pdf"/);
    assert.doesNotMatch(html, /href="\/app|href="\/login|oml-btn|<form|<button/);
  });

  it("shows the level next to the date for premium and ultra, and only the date for standard", () => {
    const page = (level?: GridLevel) => renderToStaticMarkup(<GridSharePage view={reading(MIXED, [], level)} brand={AGENCY} texts={TEXTS} lang="en" pdfHref="/p" />);
    assert.match(page(), /<\/span>December 10, 2026<\/p>/);
    assert.match(page("standard"), /<\/span>December 10, 2026<\/p>/);
    assert.match(page("premium"), /<\/span>December 10, 2026 · Premium, top 20<\/p>/);
    assert.match(page("ultra"), /<\/span>December 10, 2026 · Ultra, top 100<\/p>/);
  });

  it("an ultra reading marks a pin without a rank as outside the top 100", () => {
    const ultra = renderToStaticMarkup(<GridSharePage view={reading(MIXED, [], "ultra")} brand={AGENCY} texts={TEXTS} lang="en" pdfHref="/p" />);
    assert.match(ultra, /aria-label="Row 3, column 1, outside the top 100"[^>]*>100\+</);
    const standard = renderToStaticMarkup(<GridSharePage view={reading(MIXED)} brand={AGENCY} texts={TEXTS} lang="en" pdfHref="/p" />);
    assert.match(standard, /aria-label="Row 3, column 1, outside the top 20"[^>]*>20\+</);
    assert.equal(shareView(reading(MIXED, [], "ultra")).level, "ultra");
    assert.equal(shareView(reading(MIXED)).level, "standard");
  });

  it("asks for map tiles with the site origin as referrer, never with the share link", () => {
    const html = renderToStaticMarkup(<GridSharePage view={reading(MIXED)} brand={AGENCY} texts={TEXTS} lang="en" pdfHref="/p" />);
    const tiles = html.match(/<img[^>]*tile\.openstreetmap\.org[^>]*>/g) ?? [];
    assert.ok(tiles.length > 0);
    for (const tile of tiles) assert.match(tile, /referrerPolicy="origin"/i);
  });

  it("says so when no business is ahead", () => {
    const html = renderToStaticMarkup(<GridSharePage view={reading([1, 1, 1, 1, 1, 1, 1, 1, 1])} brand={AGENCY} texts={TEXTS} lang="en" pdfHref="/p" />);
    assert.match(html, /No business ranks ahead of Padaria do Largo at these pins\./);
    assert.match(html, /data-share="top3">100</);
  });

  it("white label: the product line shows by default and is gone when hidden", () => {
    const vista = reading(MIXED);
    const shown = renderToStaticMarkup(<GridSharePage view={vista} brand={AGENCY} texts={TEXTS} lang="en" pdfHref="/p" />);
    assert.match(shown, /Made with Open Map SEO/);
    const hidden = renderToStaticMarkup(<GridSharePage view={vista} brand={{ ...AGENCY, showProduct: false }} texts={TEXTS} lang="en" pdfHref="/p" />);
    assert.doesNotMatch(hidden, /Open Map/i);
    assert.match(hidden, /Pin Agency/);
  });
});

describe("grid PDF", () => {
  const view = shareView(reading(MIXED, [{ name: "Padaria Central", ranks: [1, 1, 1, 1, 1, 1, 1, 1, 1] }]));

  it("is a valid PDF with the same content as the share page", () => {
    const pdf = gridPdf(view, AGENCY, TEXTS, "en", "December 10, 2026");
    const raw = Buffer.from(pdf).toString("latin1");
    assert.ok(raw.startsWith("%PDF-1.4"));
    assert.ok(raw.trimEnd().endsWith("%%EOF"));
    const xref = Number(/startxref\n(\d+)/.exec(raw)![1]);
    assert.equal(raw.slice(xref, xref + 4), "xref");
    const text = pdfText(pdf);
    for (const expected of ["Pin Agency", "Rank grid", "Padaria do Largo", "December 10, 2026", "ATRP", "8.4", "SoLV", "33%", "ARP", "Rank at each pin", "20+", "Businesses ahead", "1. Padaria Central", "Top 3 at 100% of pins", "Prepared by Pin Agency", "Made with Open Map SEO"]) {
      assert.ok(text.includes(expected), expected);
    }
    assert.ok(text.includes("\u0093padaria\u0094 on a 3\u00d73 grid"), "reading line");
    assert.equal((raw.match(/ c\n?/g) ?? []).length >= 9 * 4, true);
    assert.ok(raw.includes("0.478 0.122 0.635 rg"), "brand colour");
  });

  it("prints the level next to the date for premium and ultra", () => {
    const text = (level?: GridLevel) => pdfText(gridPdf(shareView(reading(MIXED, [], level)), AGENCY, TEXTS, "en", "December 10, 2026"));
    assert.ok(text("premium").includes("December 10, 2026 \u00b7 Premium, top 20"));
    assert.ok(text("ultra").includes("December 10, 2026 \u00b7 Ultra, top 100"));
    assert.ok(text("ultra").includes("100+"));
    assert.doesNotMatch(text(), /Premium|Ultra/);
    assert.ok(text().includes("December 10, 2026"));
  });

  it("white label: no product name anywhere in the file", () => {
    const pdf = gridPdf(view, { ...AGENCY, showProduct: false }, TEXTS, "en", "December 10, 2026");
    assert.doesNotMatch(Buffer.from(pdf).toString("latin1"), /Open ?Map/i);
    assert.ok(pdfText(pdf).includes("Pin Agency"));
  });

  it("draws the largest grid and a long list without losing a page", () => {
    const size = gridSize(15)!;
    const points: GridPoint[] = gridPoints(CENTER, size).map((point, index) => ({ ...point, rank: (index % 22) + 1 > 20 ? null : (index % 22) + 1 }));
    const competitors = Array.from({ length: 40 }, (_, index) => ({ key: `k${index}`, name: `Business ${index}`, category: null, rating: null, reviews: null, ranks: points.map(() => 1) }));
    const big = shareView(readingView({ name: "Padaria", reading: { palavra: "pão", size: size, pontos: points, concorrentes: competitors, lidaEm: new Date() } }));
    assert.equal(big.ahead.length, 20);
    const raw = Buffer.from(gridPdf(big, AGENCY, TEXTS, "en", "")).toString("latin1");
    assert.ok(Number(/\/Count (\d+)/.exec(raw)![1]) >= 2);
  });

  it("names the file after the business and the keyword", () => {
    assert.equal(pdfFileName("Padaria do Largo", "padaria artesanal"), "padaria-do-largo-padaria-artesanal.pdf");
    assert.equal(pdfFileName("", ""), "grid.pdf");
  });
});
