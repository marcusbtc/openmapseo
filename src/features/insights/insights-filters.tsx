import { PERIODS, type InsightsPeriod } from "@/platform/google-business/performance-api";

import type { InsightsT } from "./insights-view";
import { MenuInsights } from "./menu";

export const GOALS = ["calls", "directions", "website", "bookings"] as const;
export type Meta = (typeof GOALS)[number];
export function readMeta(v: unknown): Meta {
  return (GOALS as readonly unknown[]).includes(v) ? (v as Meta) : "calls";
}

export function hrefInsights(p: InsightsPeriod, meta: Meta) {
  const q = new URLSearchParams();
  if (p !== 30) q.set("p", String(p));
  if (meta !== "calls") q.set("meta", meta);
  const s = q.toString();
  return s ? `/app/insights?${s}` : "/app/insights";
}

const PERIOD_MONTHS: Partial<Record<InsightsPeriod, number>> = { 90: 3, 180: 6, 365: 12, 545: 18 };

export function periodLabel(t: InsightsT, p: InsightsPeriod): string {
  const months = PERIOD_MONTHS[p];
  return months ? t("lastMonths", { n: months }) : t("lastDays", { n: p });
}

export function InsightsPeriods({
  current,
  meta,
  label,
  title,
}: {
  current: InsightsPeriod;
  meta: Meta;
  label: (n: number) => string;
  title: string;
}) {
  return (
    <MenuInsights
      key={current}
      label={title}
      value={label(current)}
      aria={`${title}: ${label(current)}`}
      items={PERIODS.map((p) => ({ href: hrefInsights(p, meta), text: label(p), current: p === current }))}
    />
  );
}
