import "server-only";

import type { PriceItem } from "@/features/gbp/prices";
import { refundCharge, spendCredits } from "@/features/gbp/record";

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
