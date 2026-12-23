import "server-only";

import { sees } from "@/features/team/roles";
import type { Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";

export type EditorBusiness = { id: string; name: string; city: string | null; inactive?: true };

export async function editorBusinesses(scope: Pick<Scope, "accountId" | "perfis">, campaignProfileId: string | null): Promise<EditorBusiness[]> {
  const active = await db.googleProfile.findMany({ where: { accountId: scope.accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true, name: true, city: true } });
  const visible: EditorBusiness[] = active.filter((p) => sees(scope.perfis, p.id));
  if (!campaignProfileId || visible.some((p) => p.id === campaignProfileId) || !sees(scope.perfis, campaignProfileId)) return visible;
  const original = await db.googleProfile.findFirst({ where: { id: campaignProfileId, accountId: scope.accountId, active: false }, select: { id: true, name: true, city: true } });
  return original ? [{ ...original, inactive: true }, ...visible] : visible;
}
