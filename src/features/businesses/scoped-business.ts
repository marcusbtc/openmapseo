import "server-only";

import { can, sees, type Permission } from "@/platform/auth/roles";
import { currentScope, type Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { TranslatableError } from "@/platform/i18n/error";

import { hasBusiness, MAIN_FIRST } from "./main-id";

export type ScopedBusiness = { id: string; name: string; city: string | null; googleLocation: string | null };

export type RequestedBusiness = { state: "found"; business: ScopedBusiness } | { state: "none" } | { state: "refused" };

type BusinessScope = Pick<Scope, "accountId" | "role" | "profiles"> & Partial<Pick<Scope, "chosen">>;

const FIELDS = { id: true, name: true, city: true, googleLocation: true } as const;

export async function scopedBusiness(scope: BusinessScope, profileId: unknown): Promise<ScopedBusiness | null> {
  if (typeof profileId !== "string" || !profileId || !sees(scope.profiles, profileId)) return null;
  return db.googleProfile.findFirst({ where: { id: profileId, accountId: scope.accountId, active: true }, select: FIELDS });
}

export async function requestedBusiness(scope: BusinessScope, requested: string | string[] | undefined): Promise<RequestedBusiness> {
  if (requested !== undefined) {
    const business = await scopedBusiness(scope, requested);
    return business ? { state: "found", business } : { state: "refused" };
  }
  const chosen = await scopedBusiness(scope, scope.chosen);
  if (chosen) return { state: "found", business: chosen };
  const main = await db.googleProfile.findFirst({
    where: { accountId: scope.accountId, active: true, ...(scope.profiles ? { id: { in: scope.profiles } } : {}) },
    orderBy: MAIN_FIRST,
    select: FIELDS,
  });
  return main ? { state: "found", business: main } : { state: "none" };
}

export async function mainBusinessFor(scope: BusinessScope): Promise<ScopedBusiness | null> {
  const main = await requestedBusiness({ ...scope, profiles: null, chosen: null }, undefined);
  return main.state === "found" && sees(scope.profiles, main.business.id) ? main.business : null;
}

export async function saveChoice(userId: string, profileId: string): Promise<void> {
  await db.user.update({ where: { id: userId }, data: { chosenProfileId: profileId } });
}

export async function actionBusiness(scope: BusinessScope, profileId: unknown, permission: Permission): Promise<ScopedBusiness> {
  if (!can(scope.role, permission)) throw new TranslatableError("servidor.acesso", "semPermissao");
  const business = await scopedBusiness(scope, profileId);
  if (!business) throw new TranslatableError("servidor.acesso", "clienteFora");
  return business;
}

export async function businessForAction(profileId: unknown, permission: Permission = "escrever"): Promise<{ accountId: string; userId: string; business: ScopedBusiness }> {
  const scope = await currentScope();
  if (!scope) throw new TranslatableError("servidor.acesso", "semConta");
  return { accountId: scope.accountId, userId: scope.userId, business: await actionBusiness(scope, profileId, permission) };
}

export async function businessOrNoneForAction(profileId: string | null): Promise<{ accountId: string; profileId: string | null }> {
  if (profileId !== null) {
    const { accountId, business } = await businessForAction(profileId);
    return { accountId, profileId: business.id };
  }
  const scope = await currentScope();
  if (!scope) throw new TranslatableError("servidor.acesso", "semConta");
  if (!can(scope.role, "escrever")) throw new TranslatableError("servidor.acesso", "semPermissao");
  if (await hasBusiness(scope.accountId)) throw new TranslatableError("servidor.acesso", "clienteFora");
  return { accountId: scope.accountId, profileId: null };
}
