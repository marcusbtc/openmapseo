import "server-only";

import { MAIN_FIRST } from "@/features/businesses/main-id";
import { sees } from "@/platform/auth/roles";
import type { Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";

export type EditorBusiness = { id: string; name: string; city: string | null; inactive?: true };

export async function editorBusinesses(scope: Pick<Scope, "accountId" | "profiles">, campaignProfileId: string): Promise<EditorBusiness[]> {
  const active = await db.googleProfile.findMany({ where: { accountId: scope.accountId, active: true }, orderBy: MAIN_FIRST, select: { id: true, name: true, city: true } });
  const visible: EditorBusiness[] = active.filter((p) => sees(scope.profiles, p.id));
  if (visible.some((p) => p.id === campaignProfileId) || !sees(scope.profiles, campaignProfileId)) return visible;
  const original = await db.googleProfile.findFirst({ where: { id: campaignProfileId, accountId: scope.accountId, active: false }, select: { id: true, name: true, city: true } });
  return original ? [{ ...original, inactive: true }, ...visible] : visible;
}
