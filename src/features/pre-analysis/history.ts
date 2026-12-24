import { readSnapshot } from "@/features/proposals/model";
import { formatDate } from "@/platform/i18n/dates";

import type { PreAnalysisCopy } from "./copy";
import { pdfDe, type PdfBrand } from "./pdf";
import { buildReport } from "./report";
import { requestOf } from "./request";
import { scoreLevel } from "./scale";
import type { Depth, Level, Report } from "./types";
import { vistaDe, type Vista } from "./view";

export type SavedRow = { id: string; placeId: string; depth: string; dataJson: string; createdAt: Date };

export type SavedReport = { report: Report; depth: Depth; profileOnly: boolean };

export type HistoryEntry = {
  id: string;
  name: string;
  depth: Depth;
  profileOnly: boolean;
  score: number;
  level: Level;
  change: number | null;
  readAt: string;
};

export type OpenedPreAnalysis = { id: string; placeId: string; depth: Depth; vista: Vista };

export function savedReport(row: SavedRow, hideOpenItems = false): SavedReport | null {
  const data = readSnapshot(row.dataJson);
  const depth: Depth = row.depth === "completa" ? "completa" : "rapida";
  const profileOnly = depth === "completa" && !data?.reading;
  const request = requestOf({ placeId: row.placeId, profundidade: profileOnly ? "rapida" : depth, esconderPendencias: hideOpenItems });
  if (!data || !request.ok) return null;
  const readings = { posts: null, avaliacoes: null, concorrentes: null, ...data.reading, ficha: data.listing, readAt: data.reading?.readAt ?? row.createdAt.toISOString() };
  const report = buildReport({ pedido: request.pedido, readings, origem: "real" });
  return { report: { ...report, cobranca: { profundidade: "rapida", creditos: 0, aumentoPendente: null } }, depth, profileOnly };
}

export function openedPreAnalysis(row: SavedRow, copy: PreAnalysisCopy): OpenedPreAnalysis | null {
  const saved = savedReport(row);
  if (!saved) return null;
  return { id: row.id, placeId: row.placeId, depth: saved.depth, vista: { ...vistaDe(saved.report, copy, saved.profileOnly), profundidade: saved.depth } };
}

export function savedPdf(row: SavedRow, hideOpenItems: boolean, brand: PdfBrand, copy: PreAnalysisCopy): { pdf: Uint8Array; fileName: string } | null {
  const saved = savedReport(row, hideOpenItems);
  return saved ? { pdf: pdfDe(saved.report, brand, copy), fileName: vistaDe(saved.report, copy).fileName } : null;
}

export function historyOf(newestFirst: readonly SavedRow[], locale: string): HistoryEntry[] {
  const read = newestFirst.flatMap((row) => {
    const saved = savedReport(row);
    return saved ? [{ row, saved }] : [];
  });
  return read.map(({ row, saved }, index) => {
    const previous = read.slice(index + 1).find((older) => older.row.placeId === row.placeId && older.saved.depth === saved.depth && older.saved.profileOnly === saved.profileOnly);
    return {
      id: row.id,
      name: saved.report.readings.ficha.nome,
      depth: saved.depth,
      profileOnly: saved.profileOnly,
      score: saved.report.score,
      level: scoreLevel(saved.report.score),
      change: previous ? saved.report.score - previous.saved.report.score : null,
      readAt: formatDate(row.createdAt, locale, { dateStyle: "medium" }),
    };
  });
}
