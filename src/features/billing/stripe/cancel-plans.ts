import type { PrismaClient } from "@/generated/prisma/client";

export const CANCELLABLE_STATUSES = ["active", "trialing", "past_due", "unpaid", "paused", "incomplete"] as const;

export type RemoteSubscription = { id: string; status: string };

export type PlanCanceller = {
  list(customerId: string): Promise<RemoteSubscription[]>;
  cancel(subscriptionId: string): Promise<void>;
};

export type StoredPlans = { customerIds: string[]; liveIds: string[] };

export type CancelOutcome = { ok: true; canceled: string[] } | { ok: false };

const cancellable = (status: string) => (CANCELLABLE_STATUSES as readonly string[]).includes(status);

const LIVE_OBJECT_WITH_TEST_KEY = "similar object exists in live mode";

export function isMissing(error: unknown): boolean {
  const box = error && typeof error === "object" ? (error as { code?: string; statusCode?: number; message?: string }) : null;
  if (!box || String(box.message ?? "").includes(LIVE_OBJECT_WITH_TEST_KEY)) return false;
  return box.code === "resource_missing" || box.statusCode === 404;
}

export async function storedPlans(db: PrismaClient, accountId: string): Promise<StoredPlans> {
  const [customer, subscriptions] = await Promise.all([
    db.stripeCustomer.findUnique({ where: { accountId }, select: { customerId: true } }),
    db.billingSubscription.findMany({ where: { accountId }, select: { id: true, customerId: true, status: true } }),
  ]);
  const customerIds = [customer?.customerId, ...subscriptions.map((row) => row.customerId)].filter((id): id is string => Boolean(id));
  return { customerIds: [...new Set(customerIds)], liveIds: subscriptions.filter((row) => cancellable(row.status)).map((row) => row.id) };
}

export async function hasCancellablePlan(db: PrismaClient, accountId: string): Promise<boolean> {
  return (await db.billingSubscription.count({ where: { accountId, status: { in: [...CANCELLABLE_STATUSES] } } })) > 0;
}

async function listOrEmpty(stripe: PlanCanceller, customerId: string): Promise<RemoteSubscription[]> {
  try {
    return await stripe.list(customerId);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

async function cancelOne(stripe: PlanCanceller, subscriptionId: string): Promise<void> {
  try {
    await stripe.cancel(subscriptionId);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
}

async function plansToCancel(stripe: PlanCanceller, stored: StoredPlans): Promise<string[]> {
  const remote = new Map<string, string>();
  for (const customerId of stored.customerIds) {
    for (const row of await listOrEmpty(stripe, customerId)) remote.set(row.id, row.status);
  }
  const ids = new Set([...stored.liveIds.filter((id) => !remote.has(id)), ...[...remote].filter(([, status]) => cancellable(status)).map(([id]) => id)]);
  return [...ids];
}

export async function cancelAccountPlans(stripe: PlanCanceller | null, stored: StoredPlans): Promise<CancelOutcome> {
  if (!stripe) return stored.liveIds.length === 0 ? { ok: true, canceled: [] } : { ok: false };
  try {
    const ids = await plansToCancel(stripe, stored);
    for (const id of ids) await cancelOne(stripe, id);
    return { ok: true, canceled: ids };
  } catch (error) {
    console.error("[billing] could not cancel the plans before deleting an account", error instanceof Error ? error.name : "unknown");
    return { ok: false };
  }
}
