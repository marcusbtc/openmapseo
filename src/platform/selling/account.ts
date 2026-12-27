import "server-only";

import { db } from "@/platform/db/db";

type AccountQuestion = (accountId: string) => Promise<boolean>;

const CHARGED_STATUSES = ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"];

export const LOCKED_PATH: string = "/app";

export const LOCKED_STEPS: readonly string[] = [];

export const PAYMENT_REQUIRED = { status: 402, code: "payment_required", message: "This account cannot use this action." };

export const actionOpenWhileLocked: (name: string) => boolean = () => true;

export const accountLocked: AccountQuestion = async () => false;

export const accountHasPaid: AccountQuestion = async () => true;

export const paymentsHeld: (store: unknown, accountId: string) => Promise<boolean> = async () => false;

export const hasLivePlan: AccountQuestion = async (accountId) => {
  return (await db.billingSubscription.count({ where: { accountId, status: { in: CHARGED_STATUSES } } })) > 0;
};

export const endLivePlans: AccountQuestion = async (accountId) => !(await hasLivePlan(accountId));

export function warnAboutUnusedSalesSettings(): void {
  if (!process.env.STRIPE_SECRET_KEY) return;
  console.warn("[selling] STRIPE_SECRET_KEY is set, but this app does not take payments. Cancel the subscriptions that are still active in the Stripe Dashboard. The credits of each account stay.");
}
