import "server-only";

import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";
import type { PriceItem } from "@/features/gbp/prices";
import { spendCredits } from "@/features/gbp/record";
import { db } from "@/platform/db/db";

export async function debitAiCredits(accountId: string, item: PriceItem, quantity: number, reference: string): Promise<{ ok: true; charged: number } | { ok: false; saldo: number }> {
  const r = await spendCredits(accountId, item, quantity, reference, { source: "real" });
  return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
}

export async function refundAiCredits(accountId: string, credits: number, reference: string, item: PriceItem): Promise<void> {
  if (credits <= 0) return;
  await db.$transaction(async (tx) => {
    const done = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference } } });
    if (done) return;
    const balanceRow = await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
    const after = balanceRow.balance + credits;
    await tx.creditBalance.update({ where: { accountId }, data: { balance: after } });
    await tx.creditMovement.create({ data: { accountId, type: "reembolso", credits, item, reference, balanceAfter: after } });
  });
}
