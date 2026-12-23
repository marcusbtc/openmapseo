import "server-only";

import { mainBusinessId } from "@/features/businesses/main-id";
import { businessForAction } from "@/features/businesses/scoped-business";
import { hasPermission, requirePermission, type Scope } from "@/features/team/scope";
import { getAppSession } from "@/platform/auth/app-session";
import { auth } from "@/platform/auth/auth";

import type { PostReach } from "./post-scope";

export type NoOwner = { ok: false; erro: "dono" | "sessao" };

export async function googleOwner(): Promise<{ accountId: string } | NoOwner> {
  const [s, session] = await Promise.all([getAppSession(), auth()]);
  if (!s.accountId) return { ok: false, erro: "sessao" };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, erro: "dono" };
  if (!(await hasPermission("escrever"))) return { ok: false, erro: "dono" };
  return { accountId: s.accountId };
}

export async function postReach(scope: Pick<Scope, "accountId" | "perfis">): Promise<PostReach> {
  return { allowed: scope.perfis, main: await mainBusinessId(scope.accountId) };
}

export async function businessToWriteFor(profileId: unknown): Promise<{ accountId: string; profileId: string | null }> {
  const { accountId } = await requirePermission("escrever");
  if (profileId === null && !(await mainBusinessId(accountId))) return { accountId, profileId: null };
  return { accountId, profileId: (await businessForAction(profileId)).business.id };
}
