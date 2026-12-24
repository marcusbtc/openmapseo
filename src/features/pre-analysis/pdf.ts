import { MARGIN, NAVY, serialize, UTIL } from "@/features/reports/pdf-kit";

import { dayText, preAnalysisCopy, presentChecklist, ratingNumber, type PreAnalysisCopy, type PresentedItem } from "./copy";
import { drawSegment, MAP_ROOM } from "./pdf-segment";
import { pdfSheet, type PdfSheet } from "./pdf-sheet";
import { levelCounts, scoreLevel } from "./scale";
import { segmentVista } from "./segment-view";
import type { Level, Post, Report, Review } from "./types";

export { printable } from "./pdf-text";

export type PdfBrand = { name: string; footer: string | null; credit: string | null };

const MUTED = "#5b6b78";
const RAIL = "#dfe5ea";
const LEVELS: readonly Level[] = ["weak", "fair", "good"];
const LEVEL_HEX: Record<Level, string> = { weak: "#a3241b", fair: "#946200", good: "#0b6b4c" };
const SCALE_WIDTH = 96;
const ITEM_WIDTH = UTIL - SCALE_WIDTH - 24;
const REVIEWS_SHOWN = 10;
const BODY = { size: 10, leading: 14 };
const NOTE = { size: 9, leading: 12.5, hex: MUTED };

function heading(sheet: PdfSheet, text: string) {
  sheet.room(48);
  sheet.space(16);
  sheet.text(text, { size: 13, bold: true, hex: NAVY });
  sheet.space(2);
}

function drawIdentity(sheet: PdfSheet, report: Report, { t, locale }: PreAnalysisCopy) {
  const { ficha } = report.readings;
  const missing = t("report.notProvided");
  sheet.text(report.pedido.profundidade === "rapida" ? t("quickResult") : t("fullResult"), { size: 20, bold: true, hex: NAVY });
  sheet.space(4);
  sheet.text(ficha.nome, { size: 15, bold: true });
  sheet.space(2);
  sheet.text(t("report.pdfPlace", { category: ficha.categoria ?? t("report.noCategory"), address: ficha.endereco ?? t("report.noAddress") }), BODY);
  const hide = report.pedido.esconderPendencias;
  if (!hide) sheet.text(t("report.pdfContact", { phone: ficha.telefone ?? missing, site: ficha.site ?? missing }), BODY);
  if (!hide) sheet.text(
    t("report.pdfStats", {
      rating: ficha.nota === null ? t("report.noRating") : ratingNumber(ficha.nota, { t, locale }),
      reviews: ficha.totalAvaliacoes,
      photos: ficha.totalFotos,
    }),
    BODY,
  );
  if (!hide || ficha.reivindicado) sheet.text(ficha.reivindicado ? t("report.pdfClaimed") : t("report.pdfNotClaimed"), BODY);
  if (report.origem === "exemplo") sheet.text(t("report.sampleNotice"), NOTE);
  else if (report.cobranca.creditos > 0) sheet.text(t("report.pdfCharged", { n: report.cobranca.creditos }), NOTE);
}

function drawScore(sheet: PdfSheet, report: Report, { t }: PreAnalysisCopy) {
  const { score, checklist } = report;
  const radius = 32;
  sheet.room(100);
  sheet.space(92);
  const x = MARGIN + radius + 6;
  const y = sheet.y + radius + 8;
  sheet.arc(x, y, radius, 0, 360, 8, RAIL);
  if (score > 0) sheet.arc(x, y, radius, 0, score * 3.6, 8, LEVEL_HEX[scoreLevel(score)]);
  const digits = String(score);
  sheet.put(digits, x - digits.length * 5.6, y - 7, { size: 20, bold: true, hex: NAVY });
  sheet.put(`${t("report.scoreLabel")}: ${t("report.scoreOf", { score })}`, MARGIN + radius * 2 + 32, y + 3, { size: 14, bold: true, hex: NAVY });
  if (!report.pedido.esconderPendencias) sheet.put(t("report.levelCounts", levelCounts(checklist)), MARGIN + radius * 2 + 32, y - 13, NOTE);
}

function drawItem(sheet: PdfSheet, item: PresentedItem) {
  const rows = sheet.lines(item.detalhe, BODY, ITEM_WIDTH).length * BODY.leading + sheet.lines(item.why, NOTE, ITEM_WIDTH).length * NOTE.leading;
  sheet.room(Math.min(rows + 34, 400));
  sheet.space(8);
  sheet.line(MARGIN, sheet.y, UTIL, RAIL);
  sheet.space(2);
  sheet.text(item.rotulo, { size: 10.5, bold: true, leading: 15 }, ITEM_WIDTH);
  const x = MARGIN + UTIL - SCALE_WIDTH;
  const hex = LEVEL_HEX[item.level];
  sheet.put(item.levelText, x, sheet.y, { size: 9.5, bold: true, hex });
  LEVELS.forEach((level, index) => {
    sheet.box(x + index * (SCALE_WIDTH / 3), sheet.y - 11, SCALE_WIDTH / 3 - 3, 5, index <= LEVELS.indexOf(item.level) ? hex : RAIL);
  });
  sheet.text(item.detalhe, BODY, ITEM_WIDTH);
  sheet.text(item.why, NOTE, ITEM_WIDTH);
}

function drawActivity(sheet: PdfSheet, posts: Post[] | null, avaliacoes: Review[] | null, copy: PreAnalysisCopy) {
  const { t } = copy;
  heading(sheet, t("posts"));
  if (!posts?.length) sheet.text(t("report.pdfNoPosts"), BODY);
  for (const post of posts ?? []) {
    sheet.text(t("report.pdfPost", { date: dayText(post.data, copy), kind: post.tipo ?? t("report.update"), text: post.texto ?? t("report.noText") }), BODY);
    sheet.space(4);
  }
  heading(sheet, t("reviews"));
  if (!avaliacoes?.length) sheet.text(t("report.pdfNoReviews"), BODY);
  for (const review of (avaliacoes ?? []).slice(0, REVIEWS_SHOWN)) {
    const reply = review.respondida ? t("report.answered") : t("report.noReply");
    sheet.text(t("report.pdfReview", { date: dayText(review.data, copy), rating: review.nota, text: review.texto ?? t("report.noText"), reply }), BODY);
    sheet.space(4);
  }
}

function drawItems(sheet: PdfSheet, report: Report, copy: PreAnalysisCopy) {
  const items = presentChecklist(report, copy);
  const good = items.filter((item) => item.estado === "pronto");
  const open = items.length - good.length;
  if (!report.pedido.esconderPendencias) {
    heading(sheet, copy.t("ask"));
    for (const item of items) drawItem(sheet, item);
    return;
  }
  if (open > 0) {
    heading(sheet, copy.t("improve.hidden", { n: open }));
    sheet.text(copy.t("improve.hiddenNote"), BODY);
  }
  if (good.length > 0) heading(sheet, copy.t("improve.good", { n: good.length }));
  for (const item of good) drawItem(sheet, item);
}

function drawReadings(sheet: PdfSheet, report: Report, copy: PreAnalysisCopy) {
  const { t } = copy;
  const { posts, avaliacoes, concorrentes } = report.readings;
  const segment = segmentVista(report.readings, copy);
  if (segment) {
    if (segment.map) sheet.room(MAP_ROOM);
    heading(sheet, t("report.segment.title"));
    drawSegment(sheet, report.readings, segment, copy);
  }
  if (!report.pedido.esconderPendencias) drawActivity(sheet, posts, avaliacoes, copy);
  heading(sheet, t("competitors"));
  if (!concorrentes?.length) sheet.text(t("report.pdfNoCompetitors"), BODY);
  for (const { posicao, nome, categoria } of concorrentes ?? []) {
    sheet.text(t("report.pdfCompetitor", { position: posicao, name: nome, category: categoria ?? t("report.noCategory") }), BODY);
  }
}

export function pdfDe(report: Report, brand?: PdfBrand, copy: PreAnalysisCopy = preAnalysisCopy()): Uint8Array {
  const sheet = pdfSheet();
  if (brand) {
    sheet.text(brand.name, { size: 12, bold: true });
    sheet.space(6);
  }
  drawIdentity(sheet, report, copy);
  drawScore(sheet, report, copy);
  drawItems(sheet, report, copy);
  if (report.pedido.profundidade === "rapida") {
    sheet.space(12);
    sheet.text(copy.t("report.pdfQuickNote"), NOTE);
  } else drawReadings(sheet, report, copy);
  if (brand?.footer) {
    sheet.space(12);
    sheet.text(brand.footer, NOTE);
  }
  if (brand?.credit) {
    sheet.space(brand.footer ? 2 : 12);
    sheet.text(brand.credit, NOTE);
  }
  return serialize(sheet.finish());
}
