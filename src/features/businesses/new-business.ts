import "server-only";

import { giveAccountList } from "@/features/offers/store";
import type { db } from "@/platform/db/db";

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

export async function joinsAsMain(tx: Tx, accountId: string, makeMain: boolean): Promise<boolean> {
  const main = await tx.googleProfile.findFirst({ where: { accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }, { id: "asc" }], select: { id: true, favorite: true } });
  if (main && !makeMain) {
    if (!main.favorite) await tx.googleProfile.update({ where: { id: main.id }, data: { favorite: true } });
    return false;
  }
  if (main) await giveAccountList(tx, accountId, async () => main.id);
  await tx.googleProfile.updateMany({ where: { accountId, favorite: true }, data: { favorite: false } });
  return true;
}
