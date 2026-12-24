import type { AuditView, CheckId } from "@/features/site-audit/analyze";

import type { Issue, IssueCode, Severity } from "./checks";

const RANK: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

const SAME_AS_CHECK: Partial<Record<CheckId, readonly IssueCode[]>> = {
  nap: ["nap_name_missing", "nap_phone_missing", "nap_address_missing"],
  schema: ["schema_missing", "schema_incomplete"],
  map: ["no_map"],
  speed: ["slow_home"],
  product: ["product_data_missing", "product_data_incomplete"],
};

const ONLY_IN: Record<AuditView, ReadonlySet<IssueCode>> = {
  local: new Set([
    "schema_missing",
    "schema_incomplete",
    "schema_name_mismatch",
    "schema_phone_mismatch",
    "schema_address_mismatch",
    "schema_geo_far",
    "schema_hours_mismatch",
    "nap_name_missing",
    "nap_phone_missing",
    "nap_address_missing",
    "nap_phone_other",
    "no_click_to_call",
    "no_map",
    "service_page_missing",
    "city_page_missing",
  ]),
  shop: new Set(["product_data_missing", "product_data_incomplete"]),
};

export function issuesIn(view: AuditView, issues: readonly Issue[]): Issue[] {
  const hidden = ONLY_IN[view === "local" ? "shop" : "local"];
  return issues.filter((issue) => !hidden.has(issue.code));
}

export type IssueGroup = { code: IssueCode; severity: Severity; issues: Issue[] };

export function groupIssues(issues: readonly Issue[], openChecks: readonly CheckId[]): IssueGroup[] {
  const alreadyListed = new Set(openChecks.flatMap((id) => SAME_AS_CHECK[id] ?? []));
  const groups = new Map<IssueCode, IssueGroup>();
  for (const issue of issues) {
    if (alreadyListed.has(issue.code)) continue;
    const group = groups.get(issue.code) ?? { code: issue.code, severity: issue.severity, issues: [] };
    group.issues.push(issue);
    if (RANK[issue.severity] < RANK[group.severity]) group.severity = issue.severity;
    groups.set(issue.code, group);
  }
  return [...groups.values()].sort((a, b) => RANK[a.severity] - RANK[b.severity] || b.issues.length - a.issues.length);
}

export type PageTone = Severity | "clear";

export const TONES: readonly PageTone[] = ["high", "medium", "low", "clear"];

export function pageTones(urls: readonly string[], issues: readonly Issue[]): Array<{ url: string; tone: PageTone }> {
  const worst = new Map<string, Severity>();
  for (const { url, severity } of issues) {
    if (!url) continue;
    const known = worst.get(url);
    if (!known || RANK[severity] < RANK[known]) worst.set(url, severity);
  }
  return [...new Set(urls)].map((url) => ({ url, tone: worst.get(url) ?? ("clear" as const) })).sort((a, b) => TONES.indexOf(a.tone) - TONES.indexOf(b.tone));
}

export function countTones(pages: ReadonlyArray<{ tone: PageTone }>): Record<PageTone, number> {
  const total: Record<PageTone, number> = { high: 0, medium: 0, low: 0, clear: 0 };
  for (const { tone } of pages) total[tone] += 1;
  return total;
}

export function shortPath(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname === "/" && !u.search ? u.hostname.replace(/^www\./, "") : `${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}
