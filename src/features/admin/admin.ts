export const ADMIN_ROUTES = ["/api/app/image"] as const;

export const PUBLIC_ROUTES = [
  "/app",
  "/app/profile",
  "/app/insights",
  "/app/pre-analysis",
  "/app/leads",
  "/app/categories",
  "/app/grid",
  "/app/campaigns",
  "/app/competitors",
  "/app/reviews",
  "/app/reviews/analyze",
  "/app/review-card",
  "/app/keywords",
  "/app/rankings",
  "/app/posts",
  "/app/posts/analyze",
  "/app/health",
  "/app/connections",
  "/app/account",
  "/app/purchase",
  "/app/credits",
  "/app/extension",
  "/app/site-audit",
  "/app/citations",
  "/app/domain",
  "/app/search-console",
  "/app/ai-overview",
  "/app/reports",
  "/app/report-bug",
  "/app/locations",
  "/app/team",
  "/app/brand",
] as const;

const SYSTEM_SCREENS = ["/app/settings", "/app/account/configuracoes"] as const;

export function roleLinks<T extends { href: string }>(items: readonly T[], admin: boolean): T[] {
  if (admin) return [...items];
  return items.filter((item) => !adminRoute(item.href) && !(SYSTEM_SCREENS as readonly string[]).includes(cleanPath(item.href)));
}

export function cleanPath(path: string): string {
  const withoutQuery = path.split("?")[0]?.split("#")[0] ?? path;
  if (withoutQuery.length > 1 && withoutQuery.endsWith("/")) return withoutQuery.slice(0, -1);
  return withoutQuery;
}

export function adminRoute(routePath: string): boolean {
  const path = cleanPath(routePath);
  return ADMIN_ROUTES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}
