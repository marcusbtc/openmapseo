import { PrismaClient } from "@/generated/prisma/client";
import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";

import type { CreditStore } from "./credit";

function isUniqueViolation(error: unknown): boolean {
  const box = error && typeof error === "object" ? (error as { code?: string; message?: string }) : null;
  if (!box) return false;
  if (box.code === "P2002") return true;
  const msg = box.message ?? "";
  return msg.includes("Unique constraint") || msg.includes("unique");
}

export async function accountExists(db: PrismaClient, accountId: string): Promise<boolean> {
  return Boolean(await db.account.findUnique({ where: { id: accountId }, select: { id: true } }));
}

export function prismaCreditStore(db: PrismaClient): CreditStore {
  return {
    accountExists: (accountId) => accountExists(db, accountId),
    async credit(input) {
      try {
        return await db.$transaction(async (tx) => {
          const [existingEvent, existingSession, existingMovement] = await Promise.all([
            tx.stripeEvent.findUnique({ where: { eventId: input.eventId } }),
            tx.stripeEvent.findUnique({ where: { sessionId: input.sessionId } }),
            tx.creditMovement.findUnique({
              where: { accountId_reference: { accountId: input.accountId, reference: input.reference } },
            }),
          ]);
          if (existingEvent || existingSession || existingMovement) {
            const balance = await tx.creditBalance.findUnique({ where: { accountId: input.accountId } });
            return { kind: "ja_creditado" as const, balance: balance?.balance ?? 0 };
          }
          const balanceRow = await tx.creditBalance.upsert({
            where: { accountId: input.accountId },
            update: LOCK_BALANCE_ROW,
            create: { accountId: input.accountId, balance: 0 },
          });
          const balance = balanceRow.balance + input.credits;
          await tx.stripeEvent.create({
            data: {
              eventId: input.eventId,
              sessionId: input.sessionId,
              accountId: input.accountId,
              packId: input.packId,
              credits: input.credits,
            },
          });
          await tx.creditBalance.update({ where: { accountId: input.accountId }, data: { balance: balance } });
          await tx.creditMovement.create({
            data: {
              accountId: input.accountId,
              type: "recarga",
              credits: input.credits,
              item: input.packId,
              reference: input.reference,
              balanceAfter: balance,
            },
          });
          return { kind: "creditado" as const, balance: balance };
        });
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        const balance = await db.creditBalance.findUnique({ where: { accountId: input.accountId } });
        return { kind: "ja_creditado", balance: balance?.balance ?? 0 };
      }
    },
  };
}
