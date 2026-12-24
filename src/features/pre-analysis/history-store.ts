import "server-only";

import { db } from "@/platform/db/db";

import type { SavedRow } from "./history";

const HISTORY_SIZE = 30;
const COLUMNS = { id: true, placeId: true, depth: true, dataJson: true, createdAt: true } as const;

export function savedPreAnalyses(accountId: string): Promise<SavedRow[]> {
  return db.preAnalysisSnapshot.findMany({ where: { accountId }, orderBy: { createdAt: "desc" }, take: HISTORY_SIZE, select: COLUMNS });
}

export function savedPreAnalysis(accountId: string, id: string): Promise<SavedRow | null> {
  return db.preAnalysisSnapshot.findFirst({ where: { id, accountId }, select: COLUMNS });
}
