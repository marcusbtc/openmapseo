import "server-only";

import { can, readRole, type TeamRole } from "@/platform/auth/roles";
import { signedInUser } from "@/platform/auth/session";
import { db } from "@/platform/db/db";

export type Person = {
  userId: string;
  accountId: string;
  email: string;
  name: string;
  accountName: string | null;
  role: TeamRole;
  mayConnect: boolean;
};

export async function mayConnectAgents(userId: string, accountId: string): Promise<boolean> {
  const user = await db.user.findFirst({ where: { id: userId, accountId }, select: { role: true } });
  return !!user && can(readRole(user.role), "gerirConta");
}

export async function signedInPerson(): Promise<Person | null> {
  const user = await signedInUser();
  if (!user) return null;
  const row = await db.user.findUnique({ where: { id: user.id }, select: { role: true, account: { select: { name: true } } } });
  const role = readRole(row?.role);
  return { userId: user.id, accountId: user.accountId, email: user.email, name: user.nome, accountName: row?.account.name ?? null, role, mayConnect: can(role, "gerirConta") };
}
