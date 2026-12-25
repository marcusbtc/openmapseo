import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import type { ClientBrand } from "@/features/reports/brand/brand-base";

import en from "../../../../messages/en.json";
import es from "../../../../messages/es.json";
import ptBR from "../../../../messages/pt-BR.json";

import { shiftCenter } from "../grid-center";
import { readingView } from "../grid-view";
import { gridPoints, gridSize, type GridLevel } from "../model";
import { SHARE_TEXT_KEYS, shareView, type ShareTexts } from "./share-model";
import { GridSharePage } from "./share-page";
import { gridPdf } from "./share-pdf";

const texts = (messages: typeof en) => Object.fromEntries(SHARE_TEXT_KEYS.map((key) => [key, (messages.app.gridShare as Record<string, string>)[key]])) as ShareTexts;
const BRAND: ClientBrand = { name: "Pin Agency", color: "#7A1FA2", logoUrl: null, footer: null, showProduct: true };
const BUSINESS = { latitude: -23.55, longitude: -46.63 };
const RANKS = [1, 2, null, 4, 3, null, 8, null, 12];

function gridOf(options: { level?: GridLevel; movedKm?: number } = {}) {
  const size = gridSize(3)!;
  const gridCenter = options.movedKm ? shiftCenter(BUSINESS, options.movedKm * 1000, 0) : null;
  const points = gridPoints(gridCenter ?? BUSINESS, size).map((point, i) => ({ ...point, rank: RANKS[i] ?? null }));
  return readingView({ name: "Padaria do Largo", reading: { palavra: "padaria", size, level: options.level, pontos: points, concorrentes: [], lidaEm: new Date("2026-12-10T15:00:00Z"), center: BUSINESS, gridCenter } });
}

function pdfText(pdf: Uint8Array): string {
  const raw = Buffer.from(pdf).toString("latin1");
  return [...raw.matchAll(/\(((?:[^()\\]|\\.)*)\) Tj/g)].map((match) => match[1]!.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8))).replace(/\\(.)/g, "$1")).join(" ");
}

describe("ARP, ATRP and SoLV on the shared grid", () => {
  it("the share view carries the named metrics and where the grid was centred", () => {
    const view = shareView(gridOf({ movedKm: 2 }));
    assert.deepEqual([view.arp, view.solv, view.depth, view.missRank], [5, 33, 20, 21]);
    assert.ok(Math.abs(view.atrp - 93 / 9) < 1e-9);
    assert.ok(view.centerKm !== null && Math.abs(view.centerKm - 2) < 0.01);
    assert.equal(shareView(gridOf()).centerKm, null);
  });

  it("the public page shows SoLV, ARP and ATRP with their notes, and the moved centre", () => {
    const html = renderToStaticMarkup(<GridSharePage grid={gridOf({ movedKm: 2 })} brand={BRAND} texts={texts(en)} lang="en" pdfHref="/p" />);
    assert.match(html, /SoLV<\/dt><dd class="rp-kpi-value" data-share="top3">33/);
    assert.match(html, /data-share="arp">5\.0</);
    assert.match(html, /ATRP<\/dt><dd class="rp-kpi-value" data-share="average">10\.3</);
    assert.match(html, /A pin outside the top 20 counts as 21\./);
    assert.match(html, /data-share="center-note">Grid centred 2 km from the business</);
    assert.doesNotMatch(renderToStaticMarkup(<GridSharePage grid={gridOf()} brand={BRAND} texts={texts(en)} lang="en" pdfHref="/p" />), /center-note/);
  });

  it("the PDF prints the same metrics and the centre note, in each language", () => {
    const text = pdfText(gridPdf(shareView(gridOf({ movedKm: 2 })), BRAND, texts(en), "en", "December 10, 2026"));
    for (const expected of ["SoLV", "33%", "ARP", "5.0", "ATRP", "10.3", "Grid centred 2 km from the business"]) assert.ok(text.includes(expected), expected);
    const pt = pdfText(gridPdf(shareView(gridOf({ level: "ultra" })), BRAND, texts(ptBR as typeof en), "pt-BR", "10 de dezembro de 2026"));
    assert.ok(pt.includes("conta como 101"), pt);
    const spanish = pdfText(gridPdf(shareView(gridOf()), BRAND, texts(es as typeof en), "es", "10 de diciembre de 2026"));
    assert.ok(spanish.includes("10,3"), spanish);
  });
});
