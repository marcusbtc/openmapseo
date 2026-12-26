import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { gridMetrics } from "@/features/grid/metrics";
import { GridHistory } from "@/features/tracking/grid-history";

import en from "../../../messages/en.json";

import type { CampaignWithResults } from "./store";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { CampaignsScreen } = await import("./campaigns-screen");

function translate(tree: Record<string, unknown>) {
  return (key: string, values: Record<string, string | number> = {}) => {
    const text = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], tree);
    return String(text ?? key).replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
  };
}

const point = (day: number, ranks: Array<number | null>) => ({
  readAt: new Date(Date.UTC(2026, 11, day)),
  source: "real",
  size: 3,
  average: 0,
  nearAverage: 5,
  inTop3: 0,
  inTop20: 0,
  total: ranks.length,
  shape: "3|1000|square",
  metrics: gridMetrics(ranks.map((rank) => ({ rank })), 20),
});

describe("the named metrics over time", () => {
  it("the grid history lists ARP, ATRP and SoLV for each run", () => {
    const html = renderToStaticMarkup(<GridHistory points={[point(1, [1, null, 4, 2]), point(8, [null, null, null, null])]} keyword="padaria" others={[]} t={translate(en.app.tracking)} locale="en" />);
    assert.match(html, /<th scope="col">ARP<\/th><th scope="col">ATRP<\/th><th scope="col">SoLV<\/th>/);
    assert.match(html, /<td class="oml-mono">2\.3<\/td><td class="oml-mono">7\.0<\/td><td class="oml-mono">50%<\/td>/);
    assert.match(html, /<td class="oml-mono">–<\/td><td class="oml-mono">21\.0<\/td><td class="oml-mono">0%<\/td>/);
  });

  it("the campaign list shows the last run's ARP, ATRP and SoLV", () => {
    const campaign = {
      id: "c1",
      profileId: "p1",
      profileName: "Padaria",
      keywords: ["padaria"],
      shape: { size: 3, spacing: 1000, pins: null, level: "standard" },
      schedule: { frequency: "weekly", weekday: 1, hour: 9, timeZone: "America/Sao_Paulo" },
      center: null,
      language: "pt",
      active: true,
      nextAt: new Date("2026-12-21T12:00:00Z"),
      lastAt: new Date("2026-12-14T12:00:00Z"),
      status: "ok",
      summary: { slotAt: "2026-12-14T12:00:00.000Z", grids: 1, done: 1, open: 0, skipped: 0, failed: 0, credits: 3, average: 7, top3Percent: 50, depth: 20, arp: 2.3, atrp: 7, solv: 50 },
      cost: { perGrid: 3, perRun: 3, perMonth: 13, regularPerRun: 3, listPerRun: 3, pins: 9, grids: 1 },
          results: [{ keyword: "padaria", gridId: "g1", top3: 50, change: 12 }],
    } as CampaignWithResults;
    const html = renderToStaticMarkup(<CampaignsScreen t={translate(en.app.campaigns)} campaigns={[campaign]} locale="en" canEdit={false} balance="Balance" />);
    assert.match(html, /data-campaign="last">ARP 2\.3 · ATRP 7\.0 · SoLV 50%</);
    const old = { ...campaign, summary: { ...campaign.summary!, depth: null, arp: null, atrp: null, solv: null } };
    assert.match(renderToStaticMarkup(<CampaignsScreen t={translate(en.app.campaigns)} campaigns={[old]} locale="en" canEdit={false} balance="Balance" />), /data-campaign="last">Average 7\.0 · 50% in the top 3</);
  });

  it("each keyword of a schedule links to its last map and says how much it changed", () => {
    const campaign = {
      id: "c1",
      profileId: "closed",
      profileName: "Padaria",
      keywords: ["padaria", "café", "bolo"],
      shape: { size: 3, spacing: 1000, pins: null, level: "standard" },
      schedule: { frequency: "weekly", weekday: 1, hour: 9, timeZone: "America/Sao_Paulo" },
      active: true,
      nextAt: new Date("2026-12-21T12:00:00Z"),
      status: "waiting",
      summary: null,
      cost: { perGrid: 3, perRun: 9, perMonth: 39, regularPerRun: 9, listPerRun: 9, pins: 9, grids: 3 },
      results: [
        { keyword: "padaria", gridId: "g1", top3: 50, change: 12 },
        { keyword: "café", gridId: "g2", top3: 20, change: -8 },
        { keyword: "bolo", gridId: null, top3: null, change: null },
      ],
    } as unknown as CampaignWithResults;
    const html = renderToStaticMarkup(<CampaignsScreen t={translate(en.app.campaigns)} campaigns={[campaign]} openBusiness="main" locale="en" canEdit={false} balance="Balance" />);
    assert.match(html, /href="\/app\/grid\?leitura=g1">padaria<\/a>/);
    assert.match(html, /data-direction="up">\+12 pts</);
    assert.match(html, /data-direction="down">−8 pts</);
    assert.match(html, /<span class="cp-result-name">bolo<\/span><span class="oml-s cp-result-none">No run yet</);
    assert.match(html, />Padaria</);
  });
});
