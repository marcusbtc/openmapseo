import "server-only";

import { db } from "@/platform/db/db";

const ACTION = "paid-run";

type RunStore = Pick<typeof db, "apiIdempotency">;

export async function openRun(store: RunStore, accountId: string, reference: string): Promise<void> {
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

export function runsOpenedBefore(moment: Date): Promise<Array<{ accountId: string; key: string }>> {
  return db.apiIdempotency.findMany({ where: { action: ACTION, createdAt: { lt: moment } }, orderBy: { createdAt: "asc" }, select: { accountId: true, key: true } });
}

export async function forgetRunOpenedBefore(accountId: string, reference: string, moment: Date): Promise<void> {
  await db.apiIdempotency.deleteMany({ where: { accountId, action: ACTION, key: reference, createdAt: { lt: moment } } });
}
