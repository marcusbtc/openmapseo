import "server-only";

import { refundUndeliveredCharge } from "@/features/gbp/record";
import { db } from "@/platform/db/db";

const HOUR_MS = 3_600_000;
export const INTERRUPTED_AFTER_MS = HOUR_MS;
export const LOOK_BACK_MS = 7 * 24 * HOUR_MS;

type Delivered = (accountId: string, reference: string) => Promise<unknown>;

const byReference = (accountId: string, reference: string) => ({ where: { accountId_reference: { accountId, reference } }, select: { id: true } });
const segments = (reference: string, from: number, to: number) => reference.split(":").slice(from, to).join(":");

const DELIVERED: Readonly<Record<string, Delivered>> = {
  "grade:": (accountId, reference) => db.gridReading.findUnique(byReference(accountId, reference)),
  "saude:": (accountId, reference) => db.healthReading.findUnique(byReference(accountId, reference)),
  "citacoes:": (accountId, reference) => db.citationCheck.findUnique(byReference(accountId, reference)),
  "dominio:": (accountId, reference) => db.domainAnalysis.findUnique(byReference(accountId, segments(reference, 0, 2))),
  "posicao:": (accountId, reference) => db.organicRank.findFirst({ where: { accountId, round: segments(reference, 1, 3) }, select: { id: true } }),
  "visao-ia:": (accountId, reference) => db.aiOverviewCheck.findFirst({ where: { accountId, round: segments(reference, 1, 3) }, select: { id: true } }),
};

export async function refundInterruptedCharges(now = new Date()): Promise<{ charges: number; credits: number }> {
  const chargedBefore = new Date(now.getTime() - INTERRUPTED_AFTER_MS);
  const candidates = await db.creditMovement.findMany({
    where: {
      type: "gasto",
      credits: { lt: 0 },
      createdAt: { gte: new Date(now.getTime() - LOOK_BACK_MS), lt: chargedBefore },
      OR: Object.keys(DELIVERED).map((prefix) => ({ reference: { startsWith: prefix } })),
    },
    select: { accountId: true, reference: true },
    orderBy: { createdAt: "asc" },
  });
  const total = { charges: 0, credits: 0 };
  for (const { accountId, reference } of candidates) {
    const original = reference.replace(/#[1-9][0-9]*$/, "");
    const delivered = DELIVERED[`${original.split(":")[0]}:`]!;
    if (await delivered(accountId, original)) continue;
    const credits = await refundUndeliveredCharge(accountId, original, chargedBefore);
    if (credits === 0) continue;
    total.charges += 1;
    total.credits += credits;
  }
  return total;
}
