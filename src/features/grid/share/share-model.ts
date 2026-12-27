import { LEVEL_DEPTH, top3Percent, type GridLevel, type RankBand } from "../model";
import type { Place } from "../lattice";
import type { PointView, GridView } from "../grid-view";

type AheadRow = { key: string; name: string; category: string | null; nearbyAverage: number; inTop3: number; top3Percent: number };

export type ShareView = {
  business: string;
  keyword: string;
  size: number;
  custom: boolean;
  spacingKm: number;
  level: GridLevel;
  depth: number;
  readAt: Date | null;
  average: number;
  nearbyAverage: number;
  inTop3: number;
  total: number;
  top3Percent: number;
  arp: number | null;
  atrp: number;
  solv: number;
  missRank: number;
  centerKm: number | null;
  businessSlot: Place | null;
  points: PointView[];
  ahead: AheadRow[];
};

const AHEAD_LIMIT = 20;

export function shareView(view: GridView): ShareView {
  const own = view.who.findIndex((row) => row.you);
  const ahead = (own < 0 ? [] : view.who.slice(0, own)).slice(0, AHEAD_LIMIT).map((row) => ({
    key: row.key,
    name: row.name,
    category: row.category,
    nearbyAverage: row.summary.nearbyAverage,
    inTop3: row.summary.noTopo3,
    top3Percent: top3Percent(row.summary.noTopo3, row.summary.total),
  }));
  return {
    business: view.name,
    keyword: view.keyword,
    size: view.size,
    custom: view.custom,
    spacingKm: view.spacingKm,
    level: view.level,
    depth: LEVEL_DEPTH[view.level],
    readAt: view.readAt,
    average: view.summary.media,
    nearbyAverage: view.summary.nearbyAverage,
    inTop3: view.summary.noTopo3,
    total: view.summary.total,
    top3Percent: top3Percent(view.summary.noTopo3, view.summary.total),
    arp: view.metrics.arp,
    atrp: view.metrics.atrp,
    solv: view.metrics.solv,
    missRank: view.metrics.missRank,
    centerKm: view.centerKm,
    businessSlot: view.businessSlot,
    points: view.points,
    ahead,
  };
}

export const BAND_COLOR: Record<RankBand, string> = { topo: "#0B6B4C", meio: "#946200", fundo: "#C24E1C", fora: "#A3241B" };

export const SHARE_TEXT_KEYS = [
  "title",
  "reading",
  "readingPins",
  "levelPremium",
  "levelUltra",
  "nearby",
  "nearbyNote",
  "top3",
  "arp",
  "arpNote",
  "atrp",
  "atrpNote",
  "solv",
  "solvNote",
  "centerNote",
  "businessPin",
  "metricNone",
  "mapTitle",
  "legendTop",
  "legendMid",
  "legendLow",
  "legendOut",
  "outPin",
  "pinRank",
  "pinOut",
  "aheadTitle",
  "aheadNone",
  "aheadNearby",
  "aheadTop3",
  "downloadPdf",
  "preparedBy",
  "madeWith",
  "mapCredit",
] as const;

export type ShareTexts = Record<(typeof SHARE_TEXT_KEYS)[number], string>;

function shareLevelLabel(level: GridLevel, texts: ShareTexts): string | null {
  if (level === "ultra") return texts.levelUltra;
  if (level === "premium") return texts.levelPremium;
  return null;
}

export function shareDateLine(date: string, level: GridLevel, texts: ShareTexts): string {
  return [date, shareLevelLabel(level, texts)].filter(Boolean).join(" · ");
}

export function shareReading(view: Pick<ShareView, "keyword" | "size" | "custom" | "spacingKm" | "total">, texts: ShareTexts, lang: string): string {
  if (!view.custom) return fillText(texts.reading, { keyword: view.keyword, n: view.size });
  const step = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(view.spacingKm);
  return fillText(texts.readingPins, { keyword: view.keyword, total: view.total, step });
}

export function fillText(model: string, values: Record<string, string | number>): string {
  return Object.entries(values).reduce((text, [key, value]) => text.replaceAll(`{${key}}`, String(value)), model);
}
