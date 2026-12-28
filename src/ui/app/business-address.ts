import { HOSTED_BUSINESS_SCREENS } from "@/platform/public-site/pages";

export const BUSINESS_PARAM = "business";

export type AddressQuery = { get(name: string): string | null };
export type PageQuery = Record<string, string | string[] | undefined>;

export const BUSINESS_SCREENS = [
  "/app",
  "/app/ai-overview",
  "/app/ai-overview/grid",
  "/app/ai-overview/prompts",
  "/app/brand/profile",
  "/app/citations",
  "/app/competitors",
  "/app/domain",
  "/app/grid",
  "/app/grid/scheduled",
  "/app/grid/scheduled/[id]",
  "/app/grid/scheduled/new",
  "/app/health",
  "/app/insights",
  "/app/keyword-lists",
  "/app/keywords",
  "/app/leads",
  "/app/posts",
  "/app/posts/analyze",
  "/app/pre-analysis",
  "/app/products",
  "/app/profile",
  "/app/questions",
  "/app/rankings",
  "/app/review-card",
  "/app/reviews",
  "/app/reviews/analyze",
  "/app/reviews/queue",
  "/app/reviews/themes",
  "/app/search-console",
  "/app/services",
  "/app/site-audit",
] as const;

const EXACT: ReadonlySet<string> = new Set([...BUSINESS_SCREENS, ...HOSTED_BUSINESS_SCREENS]);
const SCHEDULED_GRID = /^\/app\/grid\/scheduled\/(?!new$)[^/]+$/;
const PROTECTION = /^\/app\/profile-protection\/([^/]+)$/;
const KEPT: Readonly<Record<string, readonly string[]>> = { "/app/insights": ["p", "meta"], "/app/leads": ["list", "term"], "/app/pre-analysis": ["placeId", "depth"] };

export function isBusinessScreen(pathname: string): boolean {
  return EXACT.has(pathname) || SCHEDULED_GRID.test(pathname);
}

export function businessInAddress(pathname: string, query: AddressQuery | null): string | null {
  const inPath = PROTECTION.exec(pathname)?.[1];
  return inPath ? decodeURIComponent(inPath) : (query?.get(BUSINESS_PARAM) ?? null);
}

export function addressWith(pathname: string, query: PageQuery, businessId: string): string {
  const next = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (name === BUSINESS_PARAM || value === undefined) continue;
    for (const item of [value].flat()) next.append(name, item);
  }
  next.set(BUSINESS_PARAM, businessId);
  return `${pathname}?${next}`;
}

export function withBusiness(href: string, businessId: string | null): string {
  if (!businessId || !href.startsWith("/app")) return href;
  const [address = "", hash] = href.split("#", 2);
  const [pathname = "", search = ""] = address.split("?", 2);
  const query = new URLSearchParams(search);
  if (!isBusinessScreen(pathname) || query.has(BUSINESS_PARAM)) return href;
  query.set(BUSINESS_PARAM, (pathname === "/app" && query.get("perfil")) || businessId);
  return `${pathname}?${query}${hash === undefined ? "" : `#${hash}`}`;
}

export function pickedAddress(pathname: string, query: AddressQuery | null, businessId: string): string | null {
  if (PROTECTION.test(pathname)) return `/app/profile-protection/${encodeURIComponent(businessId)}`;
  if (SCHEDULED_GRID.test(pathname)) return withBusiness("/app/grid/scheduled", businessId);
  if (!isBusinessScreen(pathname)) return null;
  const next = new URLSearchParams();
  for (const name of KEPT[pathname] ?? []) {
    const value = query?.get(name);
    if (value) next.set(name, value);
  }
  if (pathname === "/app" && query?.get("perfil")) next.set("perfil", businessId);
  next.set(BUSINESS_PARAM, businessId);
  return `${pathname}?${next}`;
}
