import "server-only";

import { chargeState } from "@/features/gbp/ledger";
import { refundCharge } from "@/features/gbp/record";
import { db } from "@/platform/db/db";

export async function refundDraft(accountId: string, credits: number, reference: string): Promise<void> {
  await refundCharge(accountId, "rascunhoIaNossa", credits, `reembolso:${reference}`);
}

export async function openCharge(accountId: string, reference: string): Promise<number> {
  const entries = await db.creditMovement.findMany({ where: { accountId, reference: { contains: reference } }, select: { reference: true, credits: true } });
  const { open, latest } = chargeState(reference, entries);
  return open ? Math.abs(entries.find((entry) => entry.reference === latest)?.credits ?? 0) : 0;
}
