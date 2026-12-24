import type { ClientBrand } from "@/features/reports/brand/brand-base";
import { BASE, HEIGHT, MARGIN, NAVY, UTIL, WIDTH, color, literal, serialize, wrap } from "@/features/reports/pdf-kit";
import { contrast } from "@/ui/accessible-color";

import type { RankBand } from "../model";
import { BAND_COLOR, fillText, shareDateLine, shareReading, type ShareTexts, type ShareView } from "./share-model";

const CIRCLE = 0.5523;
const DIGIT = 0.556;
const SECONDARY = "#33495E";
const QUIET = "#5B6E80";
const PAPER = "#FEFFFA";
const CELL_MAX = 64;
const RADIUS_MAX = 15;
const MAP_MAX = 380;

function circle(cx: number, cy: number, r: number): string {
  const k = r * CIRCLE;
  const n = (v: number) => v.toFixed(2);
  return [
    `${n(cx + r)} ${n(cy)} m`,
    `${n(cx + r)} ${n(cy + k)} ${n(cx + k)} ${n(cy + r)} ${n(cx)} ${n(cy + r)} c`,
    `${n(cx - k)} ${n(cy + r)} ${n(cx - r)} ${n(cy + k)} ${n(cx - r)} ${n(cy)} c`,
    `${n(cx - r)} ${n(cy - k)} ${n(cx - k)} ${n(cy - r)} ${n(cx)} ${n(cy - r)} c`,
    `${n(cx + k)} ${n(cy - r)} ${n(cx + r)} ${n(cy - k)} ${n(cx + r)} ${n(cy)} c`,
  ].join(" ");
}

export function gridPdf(view: ShareView, brand: ClientBrand, texts: ShareTexts, lang: string, date: string): Uint8Array {
  const pages: string[][] = [];
  let current: string[] = [];
  let y = 0;
  const one = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

  const text = (s: string, x: number, yy: number, size: number, bold: boolean, rgb: string) => {
    current.push(`BT /${bold ? "F2" : "F1"} ${size} Tf ${rgb} rg ${x.toFixed(2)} ${yy.toFixed(2)} Td ${literal(s)} Tj ET`);
  };

  const newPage = () => {
    current = [];
    pages.push(current);
    current.push(`${color(NAVY)} rg 0 ${HEIGHT - 64} ${WIDTH} 64 re f`);
    current.push(`${color(brand.color)} rg 0 ${HEIGHT - 68} ${WIDTH} 4 re f`);
    current.push(`${color(contrast(brand.color, NAVY) >= 3 ? brand.color : "#D1E231")} rg ${MARGIN} ${HEIGHT - 40} 8 8 re f`);
    text(brand.name, MARGIN + 16, HEIGHT - 40, 14, true, color(PAPER));
    y = HEIGHT - 68 - 36;
  };

  const write = (s: string, size: number, bold = false, rgb = color(NAVY), indent = 0, after = 4, width = UTIL - indent) => {
    for (const row of wrap(s, size, width)) {
      if (y - size < BASE) newPage();
      text(row, MARGIN + indent, y - size, size, bold, rgb);
      y -= size + 4;
    }
    y -= after;
  };

  const rule = () => {
    current.push(`${color("#DDE2E0")} rg ${MARGIN} ${(y - 1).toFixed(2)} ${UTIL} 0.8 re f`);
    y -= 12;
  };

  const ink = contrast(brand.color, "#FFFFFF") >= 3 ? brand.color : NAVY;
  newPage();
  write(texts.title, 11, false, color(SECONDARY), 0, 2);
  write(view.business, 22, true, color(NAVY), 0, 2);
  write(shareReading(view, texts, lang), 11, false, color(SECONDARY), 0, 2);
  const dateLine = shareDateLine(date, view.level, texts);
  if (dateLine) write(dateLine, 12, true, color(ink), 0, 14);

  rule();
  const kpis = [
    { label: texts.solv, value: `${view.solv}%`, note: fillText(texts.solvNote, { top3: view.inTop3, total: view.total }) },
    { label: texts.arp, value: view.arp === null ? texts.metricNone : one.format(view.arp), note: fillText(texts.arpNote, { depth: view.depth }) },
    { label: texts.atrp, value: one.format(view.atrp), note: fillText(texts.atrpNote, { n: view.total, depth: view.depth, miss: view.missRank }) },
    { label: texts.nearby, value: one.format(view.nearbyAverage), note: texts.nearbyNote },
  ];
  const column = UTIL / kpis.length;
  const top = y;
  let lowest = y;
  kpis.forEach((kpi, index) => {
    const x = MARGIN + index * column;
    let yy = top;
    text(kpi.label, x, yy - 10, 10, false, color(SECONDARY));
    yy -= 16;
    text(kpi.value, x, yy - 24, 24, true, color(ink));
    yy -= 32;
    for (const row of wrap(kpi.note, 9, column - 12)) {
      text(row, x, yy - 9, 9, false, color(QUIET));
      yy -= 12;
    }
    lowest = Math.min(lowest, yy);
  });
  y = lowest - 14;
  if (view.centerKm !== null) write(fillText(texts.centerNote, { km: new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(view.centerKm) }), 10, false, color(SECONDARY), 0, 8);

  rule();
  write(texts.mapTitle, 14, true, color(NAVY), 0, 6);
  const cell = Math.min(CELL_MAX, UTIL / view.size, MAP_MAX / view.size);
  const radius = Math.min(RADIUS_MAX, cell * 0.42);
  const size = Math.max(5, Math.min(12, radius * 0.9));
  const mapTop = y;
  for (const point of view.points) {
    const cx = MARGIN + cell * (point.column + 0.5);
    const cy = mapTop - cell * (point.row + 0.5);
    if (point.center) current.push(`${color(NAVY)} rg ${circle(cx, cy, radius + 2)} f`);
    current.push(`${color(BAND_COLOR[point.band])} rg ${circle(cx, cy, radius)} f`);
    const label = point.rank === null ? fillText(texts.outPin, { n: view.depth }) : String(point.rank);
    text(label, cx - (label.length * DIGIT * size) / 2, cy - size * 0.36, size, true, color(PAPER));
  }
  y = mapTop - cell * view.size - 10;

  const legend: Array<[RankBand, string]> = [["topo", texts.legendTop], ["meio", texts.legendMid], ["fundo", texts.legendLow], ["fora", texts.legendOut]];
  let x = MARGIN;
  for (const [band, label] of legend) {
    current.push(`${color(BAND_COLOR[band])} rg ${circle(x + 4, y - 5, 4)} f`);
    text(label, x + 12, y - 8, 9, false, color(SECONDARY));
    x += 12 + label.length * 9 * 0.5 + 16;
  }
  y -= 26;

  if (y - 60 < BASE) newPage();
  rule();
  write(texts.aheadTitle, 14, true, color(NAVY), 0, 4);
  if (view.ahead.length === 0) write(fillText(texts.aheadNone, { name: view.business }), 11, false, color(SECONDARY), 0, 2);
  view.ahead.forEach((row, index) => {
    const parts = [`${index + 1}. ${row.name}`, fillText(texts.aheadNearby, { average: one.format(row.nearbyAverage) }), fillText(texts.aheadTop3, { percent: row.top3Percent })];
    write(parts.join(" · "), 11, false, color(SECONDARY), 0, 2);
  });
  y -= 14;

  write(fillText(texts.preparedBy, { brand: brand.name }), 9, false, color(QUIET), 0, 2);
  if (brand.footer) write(brand.footer, 9, false, color(QUIET), 0, 2);
  if (brand.showProduct) write(texts.madeWith, 9, false, color(QUIET), 0, 0);

  return serialize(pages.map((p) => p.join("\n")));
}

export function pdfFileName(business: string, keyword: string): string {
  const name = `${business}-${keyword}`.normalize("NFD").replace(/[^\w-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").toLowerCase();
  return `${name || "grid"}.pdf`;
}
