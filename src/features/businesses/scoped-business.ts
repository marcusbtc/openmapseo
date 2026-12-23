import "server-only";

import { can, sees, type Permission } from "@/features/team/roles";
import { currentScope, type Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { TranslatableError } from "@/platform/i18n/error";

export type ScopedBusiness = { id: string; name: string; city: string | null; googleLocation: string | null };

export type RequestedBusiness = { state: "found"; business: ScopedBusiness } | { state: "none" } | { state: "refused" };

type BusinessScope = Pick<Scope, "accountId" | "papel" | "perfis">;

const FIELDS = { id: true, name: true, city: true, googleLocation: true } as const;
const MAIN_FIRST = [{ favorite: "desc" as const }, { updatedAt: "desc" as const }, { id: "asc" as const }];

export async function scopedBusiness(scope: BusinessScope, profileId: unknown): Promise<ScopedBusiness | null> {
  if (typeof profileId !== "string" || !profileId || !sees(scope.perfis, profileId)) return null;
  return db.googleProfile.findFirst({ where: { id: profileId, accountId: scope.accountId, active: true }, select: FIELDS });
}

export async function requestedBusiness(scope: BusinessScope, requested: string | string[] | undefined): Promise<RequestedBusiness> {
  if (requested !== undefined) {
    const business = await scopedBusiness(scope, requested);
    return business ? { state: "found", business } : { state: "refused" };
  }
  const main = await db.googleProfile.findFirst({
    where: { accountId: scope.accountId, active: true, ...(scope.perfis ? { id: { in: scope.perfis } } : {}) },
    orderBy: MAIN_FIRST,
    select: FIELDS,
  });
  return main ? { state: "found", business: main } : { state: "none" };
}

export async function mainBusinessFor(scope: BusinessScope): Promise<ScopedBusiness | null> {
  const main = await requestedBusiness({ ...scope, perfis: null }, undefined);
  return main.state === "found" && sees(scope.perfis, main.business.id) ? main.business : null;
}

export async function actionBusiness(scope: BusinessScope, profileId: unknown, permission: Permission): Promise<ScopedBusiness> {
  if (!can(scope.papel, permission)) throw new TranslatableError("servidor.acesso", "semPermissao");
  const business = await scopedBusiness(scope, profileId);
  if (!business) throw new TranslatableError("servidor.acesso", "clienteFora");
  return business;
}

export async function businessForPage(requested: string | string[] | undefined): Promise<RequestedBusiness> {
  const scope = await currentScope();
  return scope ? requestedBusiness(scope, requested) : { state: "refused" };
}

export async function businessForAction(profileId: unknown, permission: Permission = "escrever"): Promise<{ accountId: string; userId: string; business: ScopedBusiness }> {
  const scope = await currentScope();
  if (!scope) throw new TranslatableError("servidor.acesso", "semConta");
  return { accountId: scope.accountId, userId: scope.userId, business: await actionBusiness(scope, profileId, permission) };
}
