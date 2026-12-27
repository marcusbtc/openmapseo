import type { Translate } from "@/platform/i18n/translator";

import type { AccountFailure } from "./locations-api";

const KNOWN_FAILURES = new Set(["forbidden", "rateLimited", "unavailable", "notFound", "expiredToken", "invalidToken"]);

export function failureReason(failure: AccountFailure, t: Translate): string {
  const key = KNOWN_FAILURES.has(failure.code) ? failure.code : "other";
  return t("failureWithCode", { reason: t(`failure.${key}`), code: failure.status ?? failure.code });
}

export function failedAccountsText(accounts: ReadonlyArray<{ name: string; error: AccountFailure | null }>, t: Translate): string {
  return accounts
    .filter((a) => a.error)
    .map((a) => `${a.name}: ${failureReason(a.error as AccountFailure, t)}`)
    .join("; ");
}
