import "server-only";

import { can, readRole, sees, visibleProfiles, type Permission, type TeamRole } from "@/features/team/roles";
import { prisma } from "@/platform/db/prisma";

import type { AccountContext } from "./action";
import { AccountApiError } from "./failures";

export type KeyOwner = { userId: string; email: string; name: string; role: TeamRole; profiles: string[] | null };

const OWNER_ONLY = new AccountApiError(403, "owner_only", "Only an account owner may do this. Use a key that an owner created in the app.");
const MANAGER_ONLY = new AccountApiError(403, "manager_only", "Only an account owner or manager may do this. Use a key that an owner or manager created in the app.");
const NO_WRITE = new AccountApiError(403, "forbidden", "The person who created this key may not change this account any more.");
const PROFILE_HIDDEN = new AccountApiError(403, "forbidden", "The person who created this key may not see this profile.");

export async function keyOwner(context: AccountContext): Promise<KeyOwner | null> {
  const userId = context.key.createdById;
  if (!userId) return null;
  const user = await prisma.user.findFirst({ where: { id: userId, accountId: context.accountId }, select: { id: true, email: true, name: true, role: true } });
  if (!user) return null;
  const role = readRole(user.role);
  const [released, active] = await Promise.all([
    prisma.profileAccess.findMany({ where: { userId: user.id }, select: { profileId: true } }),
    prisma.googleProfile.findMany({ where: { accountId: context.accountId, active: true }, select: { id: true } }),
  ]);
  const profiles = visibleProfiles(role, released.map((r) => r.profileId), active.map((a) => a.id));
  return { userId: user.id, email: user.email, name: user.name, role, profiles };
}

export async function requireKeyOwner(context: AccountContext, permission: Exclude<Permission, "escrever" | "verTodos">): Promise<KeyOwner> {
  const owner = await keyOwner(context);
  if (!owner || !can(owner.role, permission)) throw permission === "gerirEquipe" ? OWNER_ONLY : MANAGER_ONLY;
  return owner;
}

export async function requireKeyWriter(context: AccountContext, profileId?: string): Promise<KeyOwner | null> {
  if (!context.key.createdById) return null;
  const owner = await keyOwner(context);
  if (!owner || !can(owner.role, "escrever")) throw NO_WRITE;
  if (profileId && !sees(owner.profiles, profileId)) throw PROFILE_HIDDEN;
  return owner;
}

export async function requireKeyViewer(context: AccountContext, profileId: string): Promise<void> {
  if (!context.key.createdById) return;
  const owner = await keyOwner(context);
  if (!owner || !sees(owner.profiles, profileId)) throw PROFILE_HIDDEN;
}

export async function requireEveryProfile(context: AccountContext): Promise<void> {
  if (!context.key.createdById) return;
  const owner = await keyOwner(context);
  if (!owner || !can(owner.role, "verTodos")) throw MANAGER_ONLY;
}

export async function requireBillingManager(context: AccountContext): Promise<void> {
  if (!context.key.createdById) return;
  const owner = await keyOwner(context);
  if (!owner || !can(owner.role, "gerirConta")) throw MANAGER_ONLY;
}
