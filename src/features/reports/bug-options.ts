export const BUG_SCREENS = [
  "dashboard",
  "profile",
  "categories",
  "insights",
  "preAnalysis",
  "grid",
  "reviews",
  "health",
  "keywords",
  "siteAudit",
  "citations",
  "domain",
  "searchConsole",
  "rankings",
  "posts",
  "aiOverview",
  "reports",
  "connections",
  "account",
  "other",
] as const;

export const BUG_FREQUENCIES = ["always", "sometimes", "once"] as const;

export type BugScreen = (typeof BUG_SCREENS)[number];
export type BugFrequency = (typeof BUG_FREQUENCIES)[number];

export const MIN_TEXT = 10;
export const MAX_TEXT = 4000;
export const MAX_EXTRA = 2000;

export const MAX_BUG_REPORTS_PER_HOUR = 5;
