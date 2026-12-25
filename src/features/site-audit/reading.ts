import type { ProfileSummary } from "@/features/reports/profile";
import type { SiteCrawlState } from "@/features/site-crawl/section";

import type { AuditView, CheckResult } from "./analyze";
import { openFixes, type Fix } from "./fixes";
import type { AuditPoint, LatestAudit } from "./run";

export type AuditReading = { score: number; checks: readonly CheckResult[]; fixes: Fix[]; history: AuditPoint[] };

export type AuditSide =
  | { kind: "first"; view: "local"; latest: null; reading: null }
  | { kind: "shopNone" | "shopFirst"; view: "shop"; latest: LatestAudit; reading: null }
  | { kind: "read"; view: AuditView; latest: LatestAudit; reading: AuditReading };

export type SiteAudit = AuditSide & { site: string; profile: ProfileSummary; crawl: SiteCrawlState };

export type AuditState = { kind: "noProfile" } | { kind: "noSite" } | SiteAudit;

function readingOf({ score, checks }: Pick<AuditReading, "score" | "checks">, view: AuditView, history: AuditPoint[]): AuditReading {
  return { score, checks, fixes: openFixes(checks, view), history };
}

export function auditSide(latest: LatestAudit | null, asked: unknown, address: string | null): AuditSide {
  if (!latest) return { kind: "first", view: "local", latest, reading: null };
  const { result, history, shopHistory } = latest;
  const opensStore = asked === "shop" || (asked !== "local" && result.shop && !address?.trim());
  if (!opensStore) return { kind: "read", view: "local", latest, reading: readingOf(result, "local", history) };
  if (result.shop) return { kind: "read", view: "shop", latest, reading: readingOf(result.shop, "shop", shopHistory) };
  return { kind: result.shop === null ? "shopNone" : "shopFirst", view: "shop", latest, reading: null };
}
