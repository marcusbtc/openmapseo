import "server-only";

import { leavesOpenRun } from "@/features/gbp/charge-kinds";
import { db } from "@/platform/db/db";

const ACTION = "paid-run";

type RunStore = Pick<typeof db, "apiIdempotency">;

export async function openRun(store: RunStore, accountId: string, reference: string): Promise<void> {
  if (!leavesOpenRun(reference)) return;
  const createdAt = new Date();
  await store.apiIdempotency.upsert({
    where: { accountId_action_key: { accountId, action: ACTION, key: reference } },
    create: { accountId, action: ACTION, key: reference, createdAt },
    update: { createdAt },
  });
}

export async function closeRun(store: RunStore, accountId: string, reference: string): Promise<void> {
  await store.apiIdempotency.deleteMany({ where: { accountId, action: ACTION, key: reference } });
}

export async function runsOpenedBefore(moment: Date): Promise<Array<{ accountId: string; reference: string }>> {
  const runs = await db.apiIdempotency.findMany({ where: { action: ACTION, createdAt: { lt: moment } }, orderBy: { createdAt: "asc" }, select: { accountId: true, key: true } });
  return runs.map(({ accountId, key }) => ({ accountId, reference: key }));
}
