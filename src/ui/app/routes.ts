import type { IconName } from "@/ui/app/icons";

export type RouteMeta = {
  prefix: string;
  labelKey: string;
  icon: IconName;
  groupKey?: string;
};

export const APP_ROUTES: readonly RouteMeta[] = [
  { prefix: "/app/posts/analyze", labelKey: "nav.posts", icon: "calendar", groupKey: "nav.groupContent" },
  { prefix: "/app/posts", labelKey: "nav.calendar", icon: "calendarGrid", groupKey: "nav.groupContent" },
  { prefix: "/app/reviews", labelKey: "nav.reviews", icon: "star", groupKey: "nav.groupAnalysis" },
  { prefix: "/app/review-card", labelKey: "titles.reviewCard", icon: "star", groupKey: "nav.groupAnalysis" },
  { prefix: "/app/connections/businesses", labelKey: "nav.locations", icon: "mapPins" },
  { prefix: "/app/connections", labelKey: "nav.connections", icon: "plug", groupKey: "nav.groupSettings" },
  { prefix: "/app/locations", labelKey: "nav.locations", icon: "mapPins" },
  { prefix: "/app/profile", labelKey: "nav.profile", icon: "pin", groupKey: "nav.groupInfo" },
  { prefix: "/app/profile-protection", labelKey: "nav.protection", icon: "shield", groupKey: "nav.groupInfo" },
  { prefix: "/app/products", labelKey: "nav.products", icon: "package", groupKey: "nav.groupInfo" },
  { prefix: "/app/services", labelKey: "nav.services", icon: "briefcase", groupKey: "nav.groupInfo" },
  { prefix: "/app/categories", labelKey: "nav.categories", icon: "tags", groupKey: "nav.groupInfo" },
  { prefix: "/app/leads", labelKey: "nav.leads", icon: "leads", groupKey: "nav.groupProspecting" },
  { prefix: "/app/pre-analysis", labelKey: "nav.pre", icon: "preAnalysis", groupKey: "nav.groupProspecting" },
  { prefix: "/app/prospect-proposals", labelKey: "nav.proposals", icon: "proposal", groupKey: "nav.groupProspecting" },
  { prefix: "/app/insights", labelKey: "nav.profileInsights", icon: "insights", groupKey: "nav.groupAnalysis" },
  { prefix: "/app/grid", labelKey: "nav.grid", icon: "grid", groupKey: "nav.groupAnalysis" },
  { prefix: "/app/campaigns", labelKey: "nav.campaigns", icon: "repeat", groupKey: "nav.groupAnalysis" },
  { prefix: "/app/competitors", labelKey: "nav.competitors", icon: "store", groupKey: "nav.groupAnalysis" },
  { prefix: "/app/health", labelKey: "nav.health", icon: "activity", groupKey: "nav.groupAnalysis" },
  { prefix: "/app/alerts", labelKey: "nav.alerts", icon: "alert", groupKey: "nav.groupAnalysis" },
  { prefix: "/app/keywords", labelKey: "nav.keywords", icon: "search", groupKey: "nav.groupResearch" },
  { prefix: "/app/keyword-lists", labelKey: "nav.keywordLists", icon: "list", groupKey: "nav.groupResearch" },
  { prefix: "/app/rankings", labelKey: "nav.rankings", icon: "trend", groupKey: "nav.groupResearch" },
  { prefix: "/app/site-audit", labelKey: "nav.siteAudit", icon: "gauge", groupKey: "nav.groupResearch" },
  { prefix: "/app/citations", labelKey: "nav.citations", icon: "quote", groupKey: "nav.groupResearch" },
  { prefix: "/app/domain", labelKey: "nav.domain", icon: "globe", groupKey: "nav.groupResearch" },
  { prefix: "/app/search-console", labelKey: "nav.searchConsole", icon: "compass", groupKey: "nav.groupResearch" },
  { prefix: "/app/reports", labelKey: "nav.clientReports", icon: "file", groupKey: "nav.groupReports" },
  { prefix: "/app/clients", labelKey: "nav.clients", icon: "users", groupKey: "nav.groupReports" },
  { prefix: "/app/ai-overview", labelKey: "nav.aiOverview", icon: "sparkles", groupKey: "nav.groupAI" },
  { prefix: "/app/team", labelKey: "nav.team", icon: "users", groupKey: "nav.groupSettings" },
  { prefix: "/app/brand", labelKey: "nav.agencyBrand", icon: "palette", groupKey: "nav.groupSettings" },
  { prefix: "/app/account", labelKey: "nav.account", icon: "settings", groupKey: "nav.groupSettings" },
  { prefix: "/app/settings", labelKey: "titles.settings", icon: "settings", groupKey: "nav.groupSettings" },
  { prefix: "/app/extension", labelKey: "extension.title", icon: "plug", groupKey: "nav.groupSettings" },
  { prefix: "/app/credits", labelKey: "titles.credits", icon: "creditCard", groupKey: "nav.groupSettings" },
  { prefix: "/app/purchase", labelKey: "titles.purchase", icon: "creditCard", groupKey: "nav.groupSettings" },
  { prefix: "/app/report-bug", labelKey: "nav.reportBug", icon: "bug", groupKey: "nav.groupSettings" },
];

const HOME_ROUTE: RouteMeta = { prefix: "/app", labelKey: "nav.home", icon: "home" };

export function routeFor(pathname: string): RouteMeta {
  return APP_ROUTES.find((route) => pathname === route.prefix || pathname.startsWith(`${route.prefix}/`)) ?? HOME_ROUTE;
}
