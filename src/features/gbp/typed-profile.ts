import "server-only";

import { joinsAsMain } from "@/features/businesses/new-business";
import { db } from "@/platform/db/db";

export type TypedProfile = { name: string; city: string; site: string | null };

export async function saveTypedProfile(accountId: string, input: TypedProfile, reuseId: string | null, options: { makeMain: boolean }): Promise<string> {
  return db.$transaction(async (tx) => {
    const reused = reuseId ? await tx.googleProfile.updateMany({ where: { id: reuseId, accountId, active: true, source: "manual" }, data: input }) : { count: 0 };
    if (reuseId && reused.count) return reuseId;
    const favorite = await joinsAsMain(tx, accountId, options.makeMain);
    const created = await tx.googleProfile.create({ data: { ...input, accountId, source: "manual", favorite }, select: { id: true } });
    return created.id;
  });
}
