import type { AuditView, CheckResult } from "./analyze";
import { openFixes, type Fix } from "./fixes";
import type { AuditPoint, LatestAudit } from "./run";

export type AuditReading = { view: AuditView; score: number; checks: readonly CheckResult[]; fixes: Fix[]; history: AuditPoint[] };

export function readingOf(latest: LatestAudit | null, view: AuditView): AuditReading | null {
  const side = view === "shop" ? latest?.result.shop : latest?.result;
  if (!latest || !side) return null;
  return { view, score: side.score, checks: side.checks, fixes: openFixes(side.checks, view), history: view === "shop" ? latest.shopHistory : latest.history };
}

export function pickView(asked: unknown, latest: LatestAudit | null, address: string | null): AuditView {
  if (!latest) return "local";
  if (asked === "shop" || asked === "local") return asked;
  return latest.result.shop && !address?.trim() ? "shop" : "local";
}
