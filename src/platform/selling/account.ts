import "server-only";

import { cancelAccountPlans, hasCancellablePlan, storedPlans } from "@/features/billing/stripe/cancel-plans";
import { PAYWALL_PATH } from "@/features/paywall/rule";
import { db } from "@/platform/db/db";

export { paymentsHeld } from "@/features/billing/stripe/reversal-store";
export { actionOpenWhileLocked, LOCKED_STEPS, PAYMENT_REQUIRED } from "@/features/paywall/rule";
export { accountHasPaid, accountLocked } from "@/features/paywall/store";

export const LOCKED_PATH: string = PAYWALL_PATH;

export async function hasLivePlan(accountId: string): Promise<boolean> {
  return hasCancellablePlan(db, accountId);
}

export async function endLivePlans(accountId: string): Promise<boolean> {
  const { stripePlanCanceller } = await import("@/features/billing/stripe/cancel-plans-stripe");
  return (await cancelAccountPlans(stripePlanCanceller(), await storedPlans(db, accountId))).ok;
}

export function warnAboutUnusedSalesSettings(): void {}
