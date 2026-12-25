import "server-only";

import type { PriceItem } from "@/features/gbp/prices";
import { refundCharge, spendCredits } from "@/features/gbp/charges";

import type { AiReference } from "./charges";

export async function debitAiCredits(accountId: string, item: PriceItem, quantity: number, reference: AiReference): Promise<{ ok: true; charged: number } | { ok: false; balance: number }> {
  const r = await spendCredits(accountId, item, quantity, reference, { source: "real" });
  return r.ok ? { ok: true, charged: r.charged } : { ok: false, balance: r.balance };
}

export async function refundAiCredits(accountId: string, credits: number, reference: string, item: PriceItem): Promise<void> {
  await refundCharge(accountId, item, credits, reference);
}
