export const BUG_SCREENS = [
  "dashboard",
  "locations",
  "profile",
  "products",
  "services",
  "categories",
  "insights",
  "preAnalysis",
  "leads",
  "grid",
  "competitors",
  "reviews",
  "health",
  "alerts",
  "keywords",
  "questions",
  "keywordLists",
  "rankings",
  "siteAudit",
  "citations",
  "domain",
  "searchConsole",
  "reports",
  "clients",
  "posts",
  "aiOverview",
  "connections",
  "team",
  "brand",
  "account",
  "credits",
  "other",
] as const;

export const BUG_FREQUENCIES = ["always", "sometimes", "once"] as const;

export type BugScreen = (typeof BUG_SCREENS)[number];
export type BugFrequency = (typeof BUG_FREQUENCIES)[number];

export const MIN_TEXT = 10;
export const MAX_TEXT = 4000;
export const MAX_EXTRA = 2000;
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;

export const MAX_BUG_REPORTS_PER_HOUR = 5;

export const REPORT_BUG_PATH = "/app/report-bug";

export const SCREEN_PATHS: Readonly<Record<Exclude<BugScreen, "other">, string>> = {
  dashboard: "/app",
  locations: "/app/locations",
  profile: "/app/profile",
  products: "/app/products",
  services: "/app/services",
  categories: "/app/categories",
  insights: "/app/insights",
  preAnalysis: "/app/pre-analysis",
  leads: "/app/leads",
  grid: "/app/grid",
  competitors: "/app/competitors",
  reviews: "/app/reviews",
  health: "/app/health",
  alerts: "/app/alerts",
  keywords: "/app/keywords",
  questions: "/app/questions",
  keywordLists: "/app/keyword-lists",
  rankings: "/app/rankings",
  siteAudit: "/app/site-audit",
  citations: "/app/citations",
  domain: "/app/domain",
  searchConsole: "/app/search-console",
  reports: "/app/reports",
  clients: "/app/clients",
  posts: "/app/posts",
  aiOverview: "/app/ai-overview",
  connections: "/app/connections",
  team: "/app/team",
  brand: "/app/brand",
  account: "/app/account",
  credits: "/app/credits",
};

const SCREEN_BY_PATH = new Map(Object.entries(SCREEN_PATHS).map(([screen, path]) => [path, screen as BugScreen]));

export function reportBugHref(pathname: string): string {
  return pathname === REPORT_BUG_PATH ? REPORT_BUG_PATH : `${REPORT_BUG_PATH}?from=${encodeURIComponent(pathname)}`;
}

export function screenFromPath(path: string | null | undefined): BugScreen | null {
  if (!path) return null;
  if (path === SCREEN_PATHS.dashboard) return "dashboard";
  const [, app, section] = path.split("/");
  return app === "app" ? (SCREEN_BY_PATH.get(`/app/${section}`) ?? null) : null;
}

export function pathOfScreen(screen: BugScreen | null): string {
  return screen && screen !== "other" ? SCREEN_PATHS[screen] : SCREEN_PATHS.dashboard;
}
