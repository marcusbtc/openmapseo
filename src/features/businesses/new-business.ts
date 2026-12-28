import "server-only";

import { giveAccountList } from "@/features/offers/store";
import type { db } from "@/platform/db/db";
import { lockAccount } from "@/platform/db/lock-account";

import { MAIN_FIRST } from "./main-id";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export async function joinsAsMain(tx: Tx, accountId: string, makeMain: boolean): Promise<boolean> {
  await lockAccount(tx, accountId);
  const main = await tx.googleProfile.findFirst({ where: { accountId, active: true }, orderBy: MAIN_FIRST, select: { id: true, favorite: true } });
  if (main && !makeMain) {
    if (!main.favorite) await tx.googleProfile.update({ where: { id: main.id }, data: { favorite: true } });
    return false;
  }
  if (main) await giveAccountList(tx, accountId, async () => main.id);
  await tx.googleProfile.updateMany({ where: { accountId, favorite: true }, data: { favorite: false } });
  return true;
}
