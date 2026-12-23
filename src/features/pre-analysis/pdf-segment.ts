import { MARGIN, NAVY, UTIL } from "@/features/reports/pdf-kit";

import type { PreAnalysisCopy } from "./copy";
import type { PdfSheet } from "./pdf-sheet";
import { mapPointsOf } from "./segment";
import type { SegmentVista } from "./segment-view";
import type { Readings } from "./types";

const MUTED = "#5b6b78";
const RAIL = "#e6ebef";
const CHART = "#3071a1";
const OWN = "#0b6b4c";
const RIVAL = "#a3241b";
const HEAT = ["#fbeeec", "#f6dcd9"];
const MAP_HEIGHT = 230;
const MAP_EDGE = 26;
const CHART_HEIGHT = 120;

export const MAP_ROOM = MAP_HEIGHT + 100;

function drawMap(sheet: PdfSheet, readings: Readings, { t }: PreAnalysisCopy) {
  const points = mapPointsOf(readings);
  if (points.length === 0) return;
  const squeeze = Math.cos((points[0].latitude * Math.PI) / 180);
  const flat = points.map((point) => ({ own: point.own, x: point.longitude * squeeze, y: point.latitude }));
  const xs = flat.map((point) => point.x);
  const ys = flat.map((point) => point.y);
  const [left, right, bottom, top] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const scale = Math.min((UTIL - MAP_EDGE * 2) / Math.max(right - left, 1e-6), (MAP_HEIGHT - MAP_EDGE * 2) / Math.max(top - bottom, 1e-6));

  sheet.room(MAP_HEIGHT + 34);
  sheet.space(MAP_HEIGHT + 10);
  const base = sheet.y;
  sheet.box(MARGIN, base, UTIL, MAP_HEIGHT, "#f4f7f9");
  const placed = flat.map((point) => ({
    own: point.own,
    x: MARGIN + UTIL / 2 + (point.x - (left + right) / 2) * scale,
    y: base + MAP_HEIGHT / 2 + (point.y - (bottom + top) / 2) * scale,
  }));
  const rivals = placed.filter((point) => !point.own);
  for (const [index, hex] of HEAT.entries()) for (const point of rivals) sheet.dot(point.x, point.y, 22 - index * 9, hex);
  for (const point of rivals) sheet.dot(point.x, point.y, 3, RIVAL);
  for (const point of placed.filter((place) => place.own)) {
    sheet.dot(point.x, point.y, 8, "#ffffff");
    sheet.dot(point.x, point.y, 6, NAVY);
  }
  sheet.space(16);
  sheet.dot(MARGIN + 4, sheet.y + 3, 4, NAVY);
  sheet.put(t("report.segment.own"), MARGIN + 13, sheet.y, { size: 9, hex: MUTED });
  sheet.dot(MARGIN + 134, sheet.y + 3, 3, RIVAL);
  sheet.put(t("report.segment.others"), MARGIN + 142, sheet.y, { size: 9, hex: MUTED });
}

function drawTop(sheet: PdfSheet, segment: SegmentVista, { t }: PreAnalysisCopy) {
  sheet.room(60);
  sheet.space(12);
  sheet.text(t("report.segment.topTitle"), { size: 11, bold: true, hex: NAVY });
  for (const place of segment.top) {
    const name = sheet.lines(t("report.segment.pdfRow", { position: place.position, name: place.name }), { size: 9.5 }, 210)[0];
    sheet.room(17);
    sheet.space(17);
    sheet.put(name, MARGIN, sheet.y, { size: 9.5, bold: place.own });
    sheet.box(MARGIN + 225, sheet.y, 170, 7, RAIL);
    if (place.share > 0) sheet.box(MARGIN + 225, sheet.y, Math.max(1.5, (170 * place.share) / 100), 7, place.own ? OWN : CHART);
    sheet.put(place.reviews, MARGIN + 405, sheet.y, { size: 9.5, hex: MUTED });
  }
}

function drawBars(sheet: PdfSheet, segment: SegmentVista, { t }: PreAnalysisCopy) {
  sheet.room(CHART_HEIGHT + 78);
  sheet.space(12);
  sheet.text(t("report.segment.barsTitle"), { size: 11, bold: true, hex: NAVY });
  sheet.text(`${segment.barsLabel}. ${segment.average}.`, { size: 9.5, hex: MUTED });
  sheet.space(CHART_HEIGHT + 12);
  const step = Math.min(26, UTIL / segment.bars.length);
  segment.bars.forEach((place, index) => {
    sheet.box(MARGIN + index * step, sheet.y, step * 0.78, Math.max(1, (CHART_HEIGHT * place.share) / 100), place.own ? OWN : CHART);
  });
  sheet.line(MARGIN, sheet.y, UTIL, MUTED);
  sheet.line(MARGIN, sheet.y + (CHART_HEIGHT * segment.averageShare) / 100, UTIL, NAVY, "[3 3] 0");
}

export function drawSegment(sheet: PdfSheet, readings: Readings, segment: SegmentVista, copy: PreAnalysisCopy) {
  sheet.text(segment.summary, { size: 10, hex: MUTED });
  drawMap(sheet, readings, copy);
  drawTop(sheet, segment, copy);
  drawBars(sheet, segment, copy);
}
