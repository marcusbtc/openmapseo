import "server-only";

import { paymentsHeld } from "@/features/billing/stripe/reversal-store";
import { decideSpend, LOCK_BALANCE_ROW } from "@/features/gbp/ledger";
import type { PriceItem } from "@/features/gbp/prices";
import type { db } from "@/platform/db/db";

export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export type Spent = { ok: true; charged: number } | { ok: false; balance: number; needed: number };

export async function spendIn(tx: Tx, accountId: string, item: PriceItem, credits: number, reference: string): Promise<Spent> {
  const balanceRow = await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
  const existing = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference } } });
  const decision = decideSpend({ balance: balanceRow.balance, referenceExists: Boolean(existing), credits, held: await paymentsHeld(tx, accountId) });
  if (decision.kind === "insuficiente") return { ok: false, balance: decision.balance, needed: decision.requested };
  if (decision.kind === "ja_lancado" || decision.credits <= 0) return { ok: true, charged: 0 };
  await tx.creditBalance.update({ where: { accountId }, data: { balance: decision.balanceAfter } });
  await tx.creditMovement.create({ data: { accountId, type: "gasto", credits: -decision.credits, item, reference, balanceAfter: decision.balanceAfter } });
  return { ok: true, charged: decision.credits };
}
