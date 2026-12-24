import "server-only";

import { auth } from "@/platform/auth/auth";
import { currentScope } from "@/features/team/scope";

import { mayReply } from "./inbox";

export type InboxAccess = { accountId: string; allowed: string[] | null; canReply: boolean };

export async function inboxAccess(): Promise<InboxAccess | null> {
  const [scope, session] = await Promise.all([currentScope(), auth()]);
  if (!scope) return null;
  return { accountId: scope.accountId, allowed: scope.perfis, canReply: mayReply(scope.papel, session?.user?.role) };
}
