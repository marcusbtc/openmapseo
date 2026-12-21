import "server-only";

import { db } from "@/platform/db/db";

import { parseCells, summarizeGrid } from "./model";

const REPORT_RUNS = 12;

export type AiGridDigestRun = { readAt: Date; prompt: string; saiv: number; competitors: Array<{ name: string; percent: number; answers: number; you: boolean }> };

export async function aiGridReportRuns(accountId: string, profileId: string, business: string, until: Date, limit = REPORT_RUNS): Promise<AiGridDigestRun[]> {
  const rows = await db.aiGridRun.findMany({ where: { accountId, profileId, doneAt: { lt: until } }, orderBy: { doneAt: "desc" }, take: limit, select: { doneAt: true, prompt: true, saiv: true, cellsJson: true } });
  return rows.map((row, index) => ({
    readAt: row.doneAt,
    prompt: row.prompt,
    saiv: row.saiv,
    competitors: index === 0 ? summarizeGrid(parseCells(row.cellsJson), business).competitors : [],
  }));
}
