export type Discount = { percent: number; until: string };

export type DiscountEnv = { CREDIT_DISCOUNT_PERCENT?: string; CREDIT_DISCOUNT_UNTIL?: string };

const MAX_DISCOUNT_PERCENT = 90;
const DAY_FORMAT = /^([0-9]{4})-([0-9]{2})-([0-9]{2})$/;
const NOON_AFTER_LAST_DAY_MS = 36 * 60 * 60_000;
const DATE_REGIONS: Record<string, string> = { es: "es-419" };

export function discountPercentOf(raw: string | undefined): number | null {
  const value = raw?.trim() ?? "";
  if (!/^[0-9]{1,2}$/.test(value)) return null;
  const percent = Number(value);
  return percent >= 1 && percent <= MAX_DISCOUNT_PERCENT ? percent : null;
}

function lastDayStart(until: string): number | null {
  const parts = DAY_FORMAT.exec(until);
  if (!parts) return null;
  const [year, month, day] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const start = new Date(Date.UTC(year, month - 1, day));
  const real = start.getUTCFullYear() === year && start.getUTCMonth() === month - 1 && start.getUTCDate() === day;
  return real ? start.getTime() : null;
}

export function discountEnd(until: string): Date | null {
  const start = lastDayStart(until);
  return start === null ? null : new Date(start + NOON_AFTER_LAST_DAY_MS);
}

function serverEnv(): DiscountEnv {
  return { CREDIT_DISCOUNT_PERCENT: process.env.CREDIT_DISCOUNT_PERCENT, CREDIT_DISCOUNT_UNTIL: process.env.CREDIT_DISCOUNT_UNTIL };
}

export function activeDiscount(now: Date = new Date(), env: DiscountEnv = serverEnv()): Discount | null {
  const percent = discountPercentOf(env.CREDIT_DISCOUNT_PERCENT);
  const until = env.CREDIT_DISCOUNT_UNTIL?.trim() ?? "";
  const end = discountEnd(until);
  if (percent === null || end === null) return null;
  return now.getTime() < end.getTime() ? { percent, until } : null;
}

export function discounted(credits: number, discount: Discount | null): number {
  if (!discount || credits <= 0) return credits;
  return Math.max(1, Math.ceil((credits * (100 - discount.percent)) / 100));
}

export function discountDate(until: string, locale: string): string {
  const start = lastDayStart(until);
  if (start === null) return until;
  return new Intl.DateTimeFormat(DATE_REGIONS[locale] ?? locale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(start));
}
