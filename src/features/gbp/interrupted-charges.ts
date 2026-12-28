import "server-only";

import { TASK_TIMEOUT_MS } from "@/features/engines/flow";
import { kindOf, type StoredKind } from "@/features/gbp/charge-kinds";
import { runsOpenedBefore } from "@/features/gbp/open-runs";
import { refundUndeliveredCharge } from "@/features/gbp/record";
import { db } from "@/platform/db/db";
import { reportJobError } from "@/platform/observability/jobs";

const HOUR_MS = 3_600_000;
export const INTERRUPTED_AFTER_MS = HOUR_MS;
export const LOOK_BACK_MS = 7 * 24 * HOUR_MS;

type FindRow = (accountId: string, reference: string, now: Date) => Promise<{ id: string } | null>;

const byReference = (accountId: string, reference: string) => ({ where: { accountId_reference: { accountId, reference } }, select: { id: true } });
const segments = (reference: string, from: number, to: number) => reference.split(":").slice(from, to).join(":");
const answeredRound = (accountId: string, reference: string) => ({ where: { accountId, round: segments(reference, 1, 3), status: "ok" }, select: { id: true } });

const ROW_THAT_KEEPS_THE_CHARGE: Readonly<Record<StoredKind, FindRow>> = {
  grade: (accountId, reference) => db.gridReading.findUnique(byReference(accountId, reference)),
  saude: (accountId, reference) => db.healthReading.findUnique(byReference(accountId, reference)),
  citacoes: (accountId, reference) => db.citationCheck.findUnique(byReference(accountId, reference)),
  dominio(accountId, reference) {
    const part = reference.endsWith(":visao") ? { overviewJson: { not: null } } : { backlinksJson: { not: null } };
    return db.domainAnalysis.findFirst({ where: { accountId, reference: segments(reference, 0, 2), ...part }, select: { id: true } });
  },
  posicao: (accountId, reference) => db.organicRank.findFirst(answeredRound(accountId, reference)),
  "visao-ia": (accountId, reference) => db.aiOverviewCheck.findFirst(answeredRound(accountId, reference)),
  "ai-grid": (accountId, reference) => db.aiGridRun.findUnique(byReference(accountId, segments(reference, 0, 3))),
  concorrentes: (accountId, reference) => db.competitorReading.findUnique(byReference(accountId, reference)),
  lacuna: (accountId, reference) => db.keywordGapReading.findUnique(byReference(accountId, reference)),
  motor(accountId, reference, now) {
    const [, engine, key] = reference.split(":");
    const taskMayAnswer = { status: "rodando", taskJson: { not: null }, createdAt: { gte: new Date(now.getTime() - TASK_TIMEOUT_MS - INTERRUPTED_AFTER_MS) } };
    return db.engineAnalysis.findFirst({ where: { accountId, engine, key, OR: [{ status: "pronta" }, taskMayAnswer] }, select: { id: true } });
  },
  sentiment: (accountId, reference) => db.reviewSentiment.findFirst({ where: { accountId, reference, status: "ready" }, select: { id: true } }),
  questions: (accountId, reference) => db.questionSearch.findUnique(byReference(accountId, reference)),
};

async function isKept(accountId: string, reference: string, now: Date): Promise<boolean> {
  const findRow = (ROW_THAT_KEEPS_THE_CHARGE as Partial<Record<string, FindRow>>)[kindOf(reference) ?? ""];
  return Boolean(await findRow?.(accountId, reference, now));
}

async function chargesOfStoredKinds(from: Date, to: Date): Promise<Array<{ accountId: string; reference: string }>> {
  const charges = await db.creditMovement.findMany({
    where: { type: "gasto", credits: { lt: 0 }, createdAt: { gte: from, lt: to }, OR: Object.keys(ROW_THAT_KEEPS_THE_CHARGE).map((kind) => ({ reference: { startsWith: `${kind}:` } })) },
    select: { accountId: true, reference: true },
    orderBy: { createdAt: "asc" },
  });
  return charges.map(({ accountId, reference }) => ({ accountId, reference: reference.replace(/#[1-9][0-9]*$/, "") }));
}

export async function refundInterruptedCharges(now = new Date()): Promise<{ charges: number; credits: number }> {
  const chargedBefore = new Date(now.getTime() - INTERRUPTED_AFTER_MS);
  const charges = await chargesOfStoredKinds(new Date(now.getTime() - LOOK_BACK_MS), chargedBefore);
  const openRuns = await runsOpenedBefore(chargedBefore);
  const total = { charges: 0, credits: 0 };
  for (const { accountId, reference } of [...charges, ...openRuns]) {
    try {
      if (await isKept(accountId, reference, now)) continue;
      const credits = await refundUndeliveredCharge(accountId, reference, chargedBefore);
      if (credits > 0) total.charges += 1;
      total.credits += credits;
    } catch (error) {
      await reportJobError("interrupted-charges", error, { accountId });
    }
  }
  return total;
}
