import type { getTranslations } from "next-intl/server";

import type { CheckResult } from "./analyze";
import { missingFields } from "./fixes";

export type AuditTranslator = Awaited<ReturnType<typeof getTranslations<"app.siteAudit">>>;

const SECONDS = ["s", "lcp"];

function wordsOf(check: CheckResult, t: AuditTranslator, language: string): Record<string, string | number> {
  const values = { ...(check.values ?? {}) };
  if (typeof values.missing === "string" && check.id !== "services") {
    const group = check.id === "nap" ? "napField" : check.id === "policies" ? "policyField" : "productField";
    values.missing = missingFields(check)
      .map((field) => t(`${group}.${field}` as "napField.name"))
      .join(", ");
  }
  for (const key of SECONDS) {
    const seconds = Number(values[key]);
    if (values[key] && Number.isFinite(seconds)) values[key] = seconds.toLocaleString(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  }
  return values;
}

export function detailOf(check: CheckResult, t: AuditTranslator, language: string): string {
  const key = check.detail === "speedPsi" && !check.values?.lcp ? "speedScoreOnly" : check.detail;
  return t(`detail.${key}` as "detail.napMissing", wordsOf(check, t, language) as { missing: string });
}

export function fixTitleOf(check: CheckResult, t: AuditTranslator, language: string): string {
  return t(`fix.${check.detail}` as "fix.napMissing", wordsOf(check, t, language) as { missing: string });
}

export function seenOf(check: CheckResult, t: AuditTranslator, language: string): string {
  return t(`seen.${check.detail}` as "seen.napMissing", wordsOf(check, t, language) as { missing: string });
}
