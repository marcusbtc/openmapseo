import "server-only";

import { chargeState } from "@/features/gbp/ledger";
import type { PriceItem } from "@/features/gbp/prices";
import { refundCharge, spendCredits } from "@/features/gbp/record";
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
  await refundCharge(accountId, item, credits, `reembolso:${reference}`);
}

export async function openCharge(accountId: string, reference: string): Promise<number> {
  const entries = await db.creditMovement.findMany({ where: { accountId, reference: { contains: reference } }, select: { reference: true, credits: true } });
  const { open, latest } = chargeState(reference, entries);
  return open ? Math.abs(entries.find((entry) => entry.reference === latest)?.credits ?? 0) : 0;
}
