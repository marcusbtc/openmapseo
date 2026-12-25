import "server-only";

import { PAIRING_KEY_PREFIX } from "@/features/extension/pairing-key";
import { db } from "@/platform/db/db";
import { endLivePlans } from "@/platform/selling/account";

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

export async function deleteAccountAfterPlans(accountId: string, beforeDelete: () => Promise<void> = async () => {}, endPlans: (accountId: string) => Promise<boolean> = endLivePlans): Promise<"deleted" | "plan_not_canceled"> {
  if (!(await endPlans(accountId))) return "plan_not_canceled";
  await beforeDelete();
  await removeAccountData(accountId);
  return "deleted";
}
