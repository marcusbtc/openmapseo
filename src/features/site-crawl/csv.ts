import { toCsv } from "@/platform/csv";

import type { Issue, IssueCode, Severity } from "./checks";

export type CrawlCsvWords = { header: [string, string, string, string]; severity: Record<Severity, string>; issue: (code: IssueCode) => string; site: string };

export function crawlCsv(issues: readonly Issue[], words: CrawlCsvWords): string {
  return toCsv(
    words.header,
    issues.map((i) => [words.severity[i.severity], words.issue(i.code), i.url ?? words.site, i.detail ?? ""]),
    { bom: true },
  );
}
