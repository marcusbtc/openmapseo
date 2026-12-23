import type { PrismaClient } from "@/generated/prisma/client";

import type { SubscriptionStore } from "./offer-events";
import { accountExists } from "./store";

export const LIVE_SUBSCRIPTION_STATUSES = ["active", "trialing", "past_due", "unpaid", "incomplete"] as const;

export const OPENING_SUBSCRIPTION_STATUSES = ["active", "trialing"] as const;

function isUniqueViolation(error: unknown): boolean {
  const box = error && typeof error === "object" ? (error as { code?: string; message?: string }) : null;
  return Boolean(box && (box.code === "P2002" || (box.message ?? "").includes("Unique constraint")));
}

async function accountGone(db: PrismaClient, accountId: string, what: string): Promise<boolean> {
  if (await accountExists(db, accountId)) return false;
  console.warn(`[billing] ${what} for a deleted account skipped`);
  return true;
}

export function prismaSubscriptionStore(db: PrismaClient): SubscriptionStore {
  return {
    accountExists: (accountId) => accountExists(db, accountId),
    async save(state) {
      if (await accountGone(db, state.accountId, "subscription update")) return;
      const data = {
        accountId: state.accountId,
        customerId: state.customerId,
        planId: state.planId,
        credits: state.credits,
        status: state.status,
        cancelAtPeriodEnd: state.cancelAtPeriodEnd,
        currentPeriodEnd: state.currentPeriodEnd,
        ...(state.checkoutSessionId ? { checkoutSessionId: state.checkoutSessionId } : {}),
        ...(state.firstInvoiceId ? { firstInvoiceId: state.firstInvoiceId } : {}),
      };
      try {
        await db.billingSubscription.upsert({ where: { id: state.id }, create: { id: state.id, ...data }, update: data });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        await db.billingSubscription.update({ where: { id: state.id }, data });
      }
    },
    async saveCustomer(accountId, customerId) {
      if (await accountGone(db, accountId, "customer update")) return;
      try {
        await db.stripeCustomer.upsert({ where: { accountId }, create: { accountId, customerId }, update: { customerId } });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
      }
    },
  };
}

export async function currentSubscription(db: PrismaClient, accountId: string) {
  const live = await db.billingSubscription.findFirst({ where: { accountId, status: { in: [...LIVE_SUBSCRIPTION_STATUSES] } }, orderBy: { createdAt: "desc" } });
  return live ?? (await db.billingSubscription.findFirst({ where: { accountId }, orderBy: { updatedAt: "desc" } }));
}

export async function hasOpeningSubscription(db: PrismaClient, accountId: string): Promise<boolean> {
  return (await db.billingSubscription.count({ where: { accountId, status: { in: [...OPENING_SUBSCRIPTION_STATUSES] } } })) > 0;
}

export async function creditedForSession(db: PrismaClient, sessionId: string): Promise<{ accountId: string; credits: number } | null> {
  const direct = await db.stripeEvent.findUnique({ where: { sessionId }, select: { accountId: true, credits: true } });
  if (direct) return direct;
  const subscription = await db.billingSubscription.findUnique({ where: { checkoutSessionId: sessionId }, select: { firstInvoiceId: true } });
  if (!subscription?.firstInvoiceId) return null;
  return db.stripeEvent.findUnique({ where: { sessionId: subscription.firstInvoiceId }, select: { accountId: true, credits: true } });
}
