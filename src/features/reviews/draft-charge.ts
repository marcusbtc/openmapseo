import "server-only";

import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";
import type { PriceItem } from "@/features/gbp/prices";
import { spendCredits } from "@/features/gbp/record";
import { db } from "@/platform/db/db";

const ITEM = "rascunhoIaNossa";

export async function chargeDraft(accountId: string, reference: string): Promise<{ ok: true; charged: number } | { ok: false }> {
  const spent = await spendCredits(accountId, ITEM, 1, reference, { source: "real" });
  return spent.ok ? { ok: true, charged: spent.charged } : { ok: false };
}

export async function refundDraft(accountId: string, credits: number, reference: string): Promise<void> {
  await refundCredits(accountId, ITEM, credits, reference);
}

export async function refundCredits(accountId: string, item: PriceItem, credits: number, reference: string): Promise<void> {
  if (credits <= 0) return;
  const refundReference = `reembolso:${reference}`;
  await db.$transaction(async (tx) => {
    const done = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId, reference: refundReference } } });
    if (done) return;
    const row = await tx.creditBalance.upsert({ where: { accountId }, update: LOCK_BALANCE_ROW, create: { accountId, balance: 0 } });
    const after = row.balance + credits;
    await tx.creditBalance.update({ where: { accountId }, data: { balance: after } });
    await tx.creditMovement.create({ data: { accountId, type: "reembolso", credits, item, reference: refundReference, balanceAfter: after } });
  });
}
