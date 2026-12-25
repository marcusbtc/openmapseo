import { quote, type PriceItem } from "@/features/gbp/prices";
import { PROTECTED_FIELDS, sameValue, type FieldValues, type ProtectedField } from "@/platform/google-business/location-fields";
import type { LiveProfile } from "@/platform/google-business/location-fields-api";

export const PERIOD_DAYS = 30;
export const PERIOD_MS = PERIOD_DAYS * 86_400_000;
export const AUTO_RESTORE_DAILY_CAP = 5;
export const CHECK_EVERY_MS = 50 * 60_000;
export const CLAIM_MS = 10 * 60_000;

const PROTECTION_STATUSES = ["on", "off", "paused"] as const;
export type ProtectionStatus = (typeof PROTECTION_STATUSES)[number];

export const CHANGE_STATUSES = ["open", "restoring", "keeping", "restored", "kept", "failed", "cleared"] as const;
export type ChangeStatus = (typeof CHANGE_STATUSES)[number];
export const OPEN_CHANGE: readonly ChangeStatus[] = ["open", "failed"];
export const WORKING_CHANGE: readonly ChangeStatus[] = ["restoring", "keeping"];

export const LOCK_PROTECTION_ROW = { autoCount: { increment: 0 } } as const;

export const CHANGE_SOURCES = ["google", "manager"] as const;
export type ChangeSource = (typeof CHANGE_SOURCES)[number];

export function priceItemFor(autoRestore: boolean): PriceItem {
  return autoRestore ? "protecaoMes" : "monitorMes";
}

export function monthlyCredits(autoRestore: boolean): number {
  return quote(priceItemFor(autoRestore));
}

export type Difference = { field: ProtectedField; source: ChangeSource; after: unknown };

export function differences(approved: FieldValues, live: LiveProfile): Difference[] {
  const out: Difference[] = [];
  for (const field of PROTECTED_FIELDS) {
    if (field === "attributes" && !live.attributesRead) continue;
    const wanted = approved[field] ?? null;
    if (live.googleFields.includes(field)) {
      const suggested = live.google[field] ?? null;
      if (!sameValue(field, suggested, wanted)) out.push({ field, source: "google", after: suggested });
      continue;
    }
    const current = live.values[field] ?? null;
    if (!sameValue(field, current, wanted)) out.push({ field, source: "manager", after: current });
  }
  return out;
}

export function currentValue(live: LiveProfile, field: ProtectedField): unknown {
  if (live.googleFields.includes(field)) return live.google[field] ?? null;
  return live.values[field] ?? null;
}

export function approvedFrom(live: LiveProfile): FieldValues {
  const out: FieldValues = {};
  for (const field of PROTECTED_FIELDS) {
    if (field === "attributes" && !live.attributesRead) continue;
    out[field] = currentValue(live, field);
  }
  return out;
}

export function readApproved(json: string): FieldValues {
  try {
    const v: unknown = JSON.parse(json);
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => (PROTECTED_FIELDS as readonly string[]).includes(k))) as FieldValues;
  } catch {
    return {};
  }
}

export function readJson(json: string): unknown {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
}

export function isField(v: unknown): v is ProtectedField {
  return typeof v === "string" && (PROTECTED_FIELDS as readonly string[]).includes(v);
}

export type Period = { start: Date; end: Date; reference: string };

export function nextPeriod(profileId: string, paidThrough: Date | null, now: Date, renewal: boolean): Period | null {
  if (paidThrough && paidThrough.getTime() > now.getTime()) return null;
  const continuous = renewal && paidThrough !== null && now.getTime() - paidThrough.getTime() < PERIOD_MS;
  const start = continuous ? paidThrough : now;
  return { start, end: new Date(start.getTime() + PERIOD_MS), reference: `protection:${profileId}:${start.toISOString()}` };
}

export function upgradeCost(autoRestore: boolean, periodCredits: number, periodItem: string | null): number {
  if (!autoRestore || periodItem === "protecaoMes") return 0;
  return Math.max(0, monthlyCredits(true) - periodCredits);
}

export function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

export function restoresLeft(autoDay: string | null, autoCount: number, now: Date, cap = AUTO_RESTORE_DAILY_CAP): number {
  return autoDay === utcDay(now) ? Math.max(0, cap - autoCount) : cap;
}
