import { REFUND_REASONS } from "@/features/gbp/ledger";
import { APP_TIME_ZONE } from "@/platform/i18n/dates";

import { labelKey } from "./model";

export const USAGE_DAYS = 30;
export const USAGE_ITEMS = 3;

const DAY_MS = 86_400_000;

export type UsageMovement = { type: string; item: string; reference: string; credits: number; createdAt: Date };
export type UsageDay = { day: string; credits: number };
export type UsageItem = { label: string; credits: number };
export type CreditUsage = { total: number; days: UsageDay[]; items: UsageItem[]; otherItems: number };

function dayReader(timeZone: string): (date: Date) => string {
  const format = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return (date) => format.format(date);
}

function lastDays(today: string, count: number): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: count }, (_, i) => new Date(end - (count - 1 - i) * DAY_MS).toISOString().slice(0, 10));
}

function refundedCharge(reference: string): string | null {
  const reason = REFUND_REASONS.find((r) => reference.startsWith(`${r}:`));
  return reason ? reference.slice(reason.length + 1) : null;
}

export function usageWindowStart(now: Date): Date {
  return new Date(now.getTime() - (USAGE_DAYS + 1) * DAY_MS);
}

export function creditUsage(movements: readonly UsageMovement[], now: Date, timeZone: string = APP_TIME_ZONE): CreditUsage {
  const dayOf = dayReader(timeZone);
  const refunds = new Map<string, number>();
  for (const m of movements) {
    const charge = m.type === "reembolso" ? refundedCharge(m.reference) : null;
    if (charge) refunds.set(charge, (refunds.get(charge) ?? 0) + Math.abs(m.credits));
  }
  const byDay = new Map(lastDays(dayOf(now), USAGE_DAYS).map((day) => [day, 0]));
  const byItem = new Map<string, number>();
  for (const m of movements) {
    if (m.type !== "gasto") continue;
    const day = dayOf(m.createdAt);
    const before = byDay.get(day);
    const kept = Math.abs(m.credits) - (refunds.get(m.reference) ?? 0);
    if (before === undefined || kept <= 0) continue;
    byDay.set(day, before + kept);
    const label = labelKey(m.type, m.item);
    byItem.set(label, (byItem.get(label) ?? 0) + kept);
  }
  const days = [...byDay].map(([day, credits]) => ({ day, credits }));
  const items = [...byItem].map(([label, credits]) => ({ label, credits })).sort((a, b) => b.credits - a.credits || a.label.localeCompare(b.label));
  const listed = items.length > USAGE_ITEMS + 1 ? USAGE_ITEMS : items.length;
  return {
    total: days.reduce((sum, d) => sum + d.credits, 0),
    days,
    items: items.slice(0, listed),
    otherItems: items.slice(listed).reduce((sum, item) => sum + item.credits, 0),
  };
}
