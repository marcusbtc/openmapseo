import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";

import { planReversal, RELEASED_DISPUTE_STATUSES, REVERSAL_ITEMS, REVERSAL_MOVEMENT, type ReversalInput, type ReversalOutcome, type ReversalStore } from "./reversal";

type Reader = Prisma.TransactionClient | PrismaClient;

function isUniqueViolation(error: unknown): boolean {
  const box = error && typeof error === "object" ? (error as { code?: string; message?: string }) : null;
  return Boolean(box && (box.code === "P2002" || (box.message ?? "").includes("Unique constraint")));
}

export async function paymentsHeld(tx: Reader, accountId: string): Promise<boolean> {
  return (await tx.paymentDispute.count({ where: { accountId, status: { notIn: [...RELEASED_DISPUTE_STATUSES] } } })) > 0;
}

async function balanceOf(db: Reader, accountId: string): Promise<number> {
  return (await db.creditBalance.findUnique({ where: { accountId } }))?.balance ?? 0;
}

async function disputeTaken(tx: Prisma.TransactionClient, disputeId: string | null) {
  if (!disputeId) return null;
  const taken = await tx.paymentReversal.aggregate({ where: { disputeId }, _sum: { claimed: true, credits: true } });
  return { claimed: taken._sum.claimed ?? 0, credits: taken._sum.credits ?? 0 };
}

async function alreadyWon(tx: Prisma.TransactionClient, disputeId: string | null): Promise<boolean> {
  if (!disputeId) return false;
  return (await tx.paymentDispute.findUnique({ where: { id: disputeId }, select: { status: true } }))?.status === "won";
}

async function reverseIn(tx: Prisma.TransactionClient, input: ReversalInput): Promise<ReversalOutcome> {
  const accountId = input.purchase.accountId;
  if (await tx.paymentReversal.findUnique({ where: { eventId: input.eventId } })) return { applied: false, balance: await balanceOf(tx, accountId), credits: 0 };
  const balanceRow = await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
  if (input.kind === "dispute" && (await alreadyWon(tx, input.disputeId))) return { applied: false, balance: balanceRow.balance, credits: 0 };
  const claims = await tx.paymentReversal.aggregate({ where: { purchaseId: input.purchase.purchaseId }, _sum: { claimed: true } });
  const plan = planReversal({
    kind: input.kind,
    share: input.share,
    claimedBefore: claims._sum.claimed ?? 0,
    balance: balanceRow.balance,
    disputeTaken: input.kind === "dispute_won" ? await disputeTaken(tx, input.disputeId) : null,
  });
  await tx.paymentReversal.create({
    data: { eventId: input.eventId, accountId, purchaseId: input.purchase.purchaseId, chargeId: input.chargeId, disputeId: input.disputeId, kind: input.kind, claimed: plan.claimed, credits: plan.credits },
  });
  if (input.disputeId && input.disputeStatus) {
    await tx.paymentDispute.upsert({
      where: { id: input.disputeId },
      create: { id: input.disputeId, accountId, chargeId: input.chargeId, purchaseId: input.purchase.purchaseId, status: input.disputeStatus },
      update: { status: input.disputeStatus },
    });
  }
  if (input.kind === "dispute_lost") return { applied: true, balance: balanceRow.balance, credits: 0 };
  const balance = balanceRow.balance - plan.credits;
  if (plan.credits !== 0) await tx.creditBalance.update({ where: { accountId }, data: { balance } });
  await tx.creditMovement.create({
    data: { accountId, type: REVERSAL_MOVEMENT, credits: -plan.credits, item: REVERSAL_ITEMS[input.kind], reference: `stripe:${input.kind.replace("_", "-")}:${input.eventId}`, balanceAfter: balance },
  });
  return { applied: true, balance, credits: plan.credits };
}

export function prismaReversalStore(db: PrismaClient): ReversalStore {
  return {
    async findPurchase(ids) {
      const row = await db.stripeEvent.findFirst({ where: { sessionId: { in: ids } }, select: { sessionId: true, accountId: true, credits: true } });
      return row ? { purchaseId: row.sessionId, accountId: row.accountId, credits: row.credits } : null;
    },
    async findDispute(disputeId) {
      return db.paymentDispute.findUnique({ where: { id: disputeId }, select: { accountId: true, purchaseId: true, chargeId: true, status: true } });
    },
    async reverse(input) {
      try {
        return await db.$transaction((tx) => reverseIn(tx, input));
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        return { applied: false, balance: await balanceOf(db, input.purchase.accountId), credits: 0 };
      }
    },
  };
}
