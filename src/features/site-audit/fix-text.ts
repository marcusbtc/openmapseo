import type { IssueGroup } from "@/features/site-crawl/overview";
import type { CrawlTranslator } from "@/features/site-crawl/section";

import type { CheckResult } from "./analyze";
import { openFixes } from "./fixes";
import { detailOf, fixTitleOf, type AuditTranslator } from "./words";

const PAGES_PER_GROUP = 20;

export function fixText({ site, checks, groups, t, tc, language }: { site: string; checks: readonly CheckResult[]; groups: readonly IssueGroup[]; t: AuditTranslator; tc: CrawlTranslator; language: string }): string {
  const fixes = openFixes(checks).map(({ check }, n) => `${n + 1}. ${fixTitleOf(check, t, language)}\n   ${detailOf(check, t, language)}`);
  const pages = groups.map((group) => {
    const places = [...new Set(group.issues.flatMap((issue) => issue.url ?? issue.detail ?? []))];
    const shown = places.slice(0, PAGES_PER_GROUP).map((place) => `   ${place}`);
    const rest = places.length > PAGES_PER_GROUP ? [`   +${places.length - PAGES_PER_GROUP}`] : [];
    return [`- ${tc(`issue.${group.code}`)}. ${tc(`how.${group.code}`)}`, ...shown, ...rest].join("\n");
  });
  return [t("copyIntro", { site }), ...fixes, ...(pages.length ? [tc("title"), ...pages] : [])].join("\n\n");
}
