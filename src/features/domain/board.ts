import { listIsWhole, type Backlink, type BacklinksReading, type OrganicOverview } from "./read";

export const BANDS = ["strong", "medium", "weak"] as const;
export type Band = (typeof BANDS)[number];

const MEDIUM_FROM = 30;
const STRONG_FROM = 60;
const SPAM_FROM = 30;
const FEW_SITES = 10;
const NEW_LINK_DAYS = 90;
const DAY_MS = 86_400_000;
const MAX_FOCUS = 3;

export function bandOf(strength: number | null): Band {
  if (strength === null || strength < MEDIUM_FROM) return "weak";
  return strength < STRONG_FROM ? "medium" : "strong";
}

export function countBands(items: readonly Pick<Backlink, "strength">[]): Record<Band, number> {
  const counts: Record<Band, number> = { strong: 0, medium: 0, weak: 0 };
  for (const item of items) counts[bandOf(item.strength)] += 1;
  return counts;
}

export function strongestFirst(items: readonly Backlink[]): Backlink[] {
  return [...items].sort((a, b) => (b.strength ?? -1) - (a.strength ?? -1));
}

export function isNewLink(firstSeen: Date | null, readAt: Date): boolean {
  return firstSeen !== null && readAt.getTime() - firstSeen.getTime() <= NEW_LINK_DAYS * DAY_MS;
}

export type SiteReading = { domain: string; backlinks: BacklinksReading | null };

export function missingSites(own: SiteReading, others: readonly SiteReading[]): Backlink[] {
  if (!own.backlinks || !listIsWhole(own.backlinks)) return [];
  const skip = new Set([own.domain, ...others.map((other) => other.domain), ...own.backlinks.items.map((item) => item.domain)]);
  const found = new Map<string, Backlink>();
  for (const item of others.flatMap((other) => other.backlinks?.items ?? [])) {
    if (skip.has(item.domain) || !item.dofollow || (item.spam ?? 0) >= SPAM_FROM) continue;
    if (bandOf(item.strength) === "weak" || found.has(item.domain)) continue;
    found.set(item.domain, item);
  }
  return strongestFirst([...found.values()]);
}

export type Focus =
  | { kind: "gap"; sites: string[] }
  | { kind: "broken"; count: number }
  | { kind: "few" }
  | { kind: "lost"; lost: number; gained: number }
  | { kind: "spam"; score: number };

export function focusOf({ own, others, organic }: { own: SiteReading; others: readonly SiteReading[]; organic: OrganicOverview | null }): Focus[] {
  const links = own.backlinks;
  const sites = missingSites(own, others).map((item) => item.domain);
  const focus: Array<Focus | null> = [
    sites.length ? { kind: "gap", sites } : null,
    links && links.broken > 0 ? { kind: "broken", count: links.broken } : null,
    links && links.domains < FEW_SITES ? { kind: "few" } : null,
    organic && organic.lostKeywords > organic.newKeywords ? { kind: "lost", lost: organic.lostKeywords, gained: organic.newKeywords } : null,
    links && (links.spam ?? 0) >= SPAM_FROM ? { kind: "spam", score: links.spam! } : null,
  ];
  return focus.filter((item): item is Focus => item !== null).slice(0, MAX_FOCUS);
}

export function pathOf(url: string, domain: string): string {
  try {
    const { hostname, pathname, search } = new URL(url);
    const host = hostname.replace(/^www\./, "");
    const path = `${pathname}${search}` || "/";
    return host === domain ? path : `${host}${path}`;
  } catch {
    return url;
  }
}
