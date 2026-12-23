import "server-only";

import { cancelAccountPlans, storedPlans, type PlanCanceller } from "@/features/billing/stripe/cancel-plans";
import { PAIRING_KEY_PREFIX } from "@/features/extension/pairing-key";
import { db } from "@/platform/db/db";

import { configKeysToDelete, draftConfigKey } from "./config-keys";
import { MODELS_WITHOUT_RELATION } from "./unrelated-models";

export async function removeAccountData(accountId: string) {
  await db.$transaction(async (tx) => {
    for (const model of MODELS_WITHOUT_RELATION) {
      const delegated = (tx as unknown as Record<string, { deleteMany(a: { where: { accountId: string } }): Promise<unknown> }>)[model];
      await delegated.deleteMany({ where: { accountId } });
    }
    const configRows = await tx.config.findMany({
      where: { OR: [{ key: draftConfigKey(accountId) }, { key: { startsWith: PAIRING_KEY_PREFIX } }] },
      select: { key: true, value: true },
    });
    await tx.config.deleteMany({ where: { key: { in: configKeysToDelete(accountId, configRows) } } });
    await tx.account.delete({ where: { id: accountId } });
  });
}

export async function deleteAccountAfterPlans(accountId: string, stripe: PlanCanceller | null, beforeDelete: () => Promise<void> = async () => {}): Promise<"deleted" | "plan_not_canceled"> {
  const outcome = await cancelAccountPlans(stripe, await storedPlans(db, accountId));
  if (!outcome.ok) return "plan_not_canceled";
  await beforeDelete();
  await removeAccountData(accountId);
  return "deleted";
}
