import "server-only";

import { cache } from "react";

import { TranslatableError } from "@/platform/i18n/error";
import { db } from "@/platform/db/db";
import { getAppSession } from "@/platform/auth/app-session";
import { sessionUser } from "@/platform/auth/session";

import { sees, readRole, visibleProfiles, can, restricted, type TeamRole, type Permission } from "@/platform/auth/roles";

export type Scope = {
  userId: string;
  accountId: string;
  papel: TeamRole;
  perfis: string[] | null;
  chosen: string | null;
};

export const currentScope = cache(async (): Promise<Scope | null> => {
  const u = await sessionUser();
  if (!u) return null;
  const row = await db.user.findUnique({ where: { id: u.id }, select: { role: true, chosenProfileId: true } });
  const role = readRole(row?.role);
  const chosen = row?.chosenProfileId ?? null;
  if (!restricted(role)) return { userId: u.id, accountId: u.accountId, papel: role, perfis: null, chosen };
  const [released, activeItems] = await Promise.all([
    db.profileAccess.findMany({ where: { userId: u.id }, select: { profileId: true } }),
    db.googleProfile.findMany({ where: { accountId: u.accountId, active: true }, select: { id: true } }),
  ]);
  return {
    userId: u.id,
    accountId: u.accountId,
    papel: role,
    perfis: visibleProfiles(
      role,
      released.map((l) => l.profileId),
      activeItems.map((a) => a.id),
    ),
    chosen,
  };
});

export async function userHasPermission(userId: string, permission: Permission): Promise<boolean> {
  const row = await db.user.findUnique({ where: { id: userId }, select: { role: true } });
  return can(readRole(row?.role), permission);
}

export async function profilesFilter(): Promise<{ id?: { in: string[] } }> {
  const e = await currentScope();
  return e?.perfis ? { id: { in: e.perfis } } : {};
}

export async function hasPermission(permission: Permission): Promise<boolean> {
  const e = await currentScope();
  return !!e && can(e.papel, permission);
}

export async function canViewProfile(profileId: string): Promise<boolean> {
  const e = await currentScope();
  return !!e && sees(e.perfis, profileId);
}

export async function requirePermission(permission: Permission): Promise<Scope> {
  const e = await currentScope();
  if (!e || !can(e.papel, permission)) throw new TranslatableError("servidor.acesso", "semPermissao");
  return e;
}

export async function writerAccount(): Promise<{ accountId: string }> {
  const { accountId } = await getAppSession();
  if (!accountId) throw new TranslatableError("servidor.acesso", "semConta");
  await requirePermission("escrever");
  return { accountId };
}
