import { MOVEMENT_TYPE_LIST, movementItemName, PRICE_NAME_LIST, type MovementType } from "@/features/account-api/price-names";
import { PAYG_ITEM, planById } from "@/features/billing/offer";
import { REVERSAL_ITEMS, REVERSAL_MOVEMENT } from "@/features/billing/stripe/reversal";
import { APP_TIME_ZONE, isoInZone } from "@/platform/i18n/dates";

export const CREDIT_PAGE_SIZE = 25;
export const CSV_LIMIT = 10_000;
export const MOVEMENT_TYPES = MOVEMENT_TYPE_LIST;

const STORED_TYPE: Record<Exclude<MovementType, "other">, string> = { spend: "gasto", refund: "reembolso", top_up: "recarga", adjustment: "ajuste", payment_reversal: REVERSAL_MOVEMENT };

const EXTRA_LABELS = ["reviewsAnalysis", "monthlyPlan", "payAsYouGo", "creditPack", "adjustment", ...Object.values(REVERSAL_ITEMS), "other"] as const;

export const LABEL_KEYS: readonly string[] = [...new Set<string>([...PRICE_NAME_LIST, ...EXTRA_LABELS])];

export function labelKey(type: string, item: string): string {
  const name = movementItemName(type, item);
  if (type === "recarga") {
    if (planById(item)) return "monthlyPlan";
    if (name === PAYG_ITEM) return "payAsYouGo";
    return "creditPack";
  }
  return LABEL_KEYS.includes(name) ? name : "other";
}

export function storedTypes(type: MovementType): { in: string[] } | { notIn: string[] } {
  return type === "other" ? { notIn: Object.values(STORED_TYPE) } : { in: [STORED_TYPE[type]] };
}

export type CreditFilter = { type: MovementType | null; month: string | null; page: number; timeZone: string };

type Search = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function readMonth(raw: unknown): string | null {
  return typeof raw === "string" && MONTH.test(raw) ? raw : null;
}

export function readTimeZone(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw || raw.length > 64) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: raw }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

export function readType(raw: unknown): MovementType | null {
  return typeof raw === "string" && (MOVEMENT_TYPES as readonly string[]).includes(raw) ? (raw as MovementType) : null;
}

export function readCreditFilter(sp: Search): CreditFilter {
  const page = Number(one(sp.page));
  return {
    type: readType(one(sp.type)),
    month: readMonth(one(sp.month)),
    page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
    timeZone: readTimeZone(one(sp.tz)) ?? APP_TIME_ZONE,
  };
}

function zoneOffsetMs(at: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(at))
      .map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return asUtc - Math.floor(at / 1000) * 1000;
}

function zonedMidnight(year: number, monthIndex: number, timeZone: string): Date {
  const wall = Date.UTC(year, monthIndex, 1);
  let at = wall - zoneOffsetMs(wall, timeZone);
  at = wall - zoneOffsetMs(at, timeZone);
  return new Date(at);
}

export function monthRange(month: string, timeZone: string): { from: Date; to: Date } {
  const m = MONTH.exec(month);
  if (!m) throw new Error(`invalid month: ${month}`);
  const year = Number(m[1]);
  const index = Number(m[2]) - 1;
  return { from: zonedMidnight(year, index, timeZone), to: zonedMidnight(year, index + 1, timeZone) };
}

function monthIn(date: Date, timeZone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit" }).formatToParts(date).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}`;
}

export function monthsBetween(first: Date | null, now: Date, timeZone: string): string[] {
  if (!first) return [];
  const start = monthIn(first, timeZone);
  let [year, month] = monthIn(now, timeZone).split("-").map(Number) as [number, number];
  const out: string[] = [];
  for (let guard = 0; guard < 240; guard += 1) {
    const key = `${year}-${String(month).padStart(2, "0")}`;
    out.push(key);
    if (key <= start) break;
    month -= 1;
    if (month === 0) {
      month = 12;
      year -= 1;
    }
  }
  return out;
}

export function profileOfReference(reference: string, profileIds: ReadonlySet<string>): string | null {
  for (const part of reference.split(/[:|]/)) if (profileIds.has(part)) return part;
  return null;
}

export type CsvRow = { at: Date; type: MovementType; typeLabel: string; what: string; profile: string | null; credits: number; balanceAfter: number };
export type CsvHeader = Record<"date" | "type" | "what" | "profile" | "credits" | "balanceAfter" | "typeCode", string>;

function textCell(value: string | null): string {
  const s = value ?? "";
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function creditsCsv(rows: readonly CsvRow[], header: CsvHeader, timeZone: string): string {
  const head = [header.date, header.type, header.what, header.profile, header.credits, header.balanceAfter, header.typeCode].map(textCell).join(",");
  const body = rows.map((r) => [isoInZone(r.at, timeZone), textCell(r.typeLabel), textCell(r.what), textCell(r.profile), String(r.credits), String(r.balanceAfter), r.type].join(","));
  return [head, ...body, ""].join("\r\n");
}
