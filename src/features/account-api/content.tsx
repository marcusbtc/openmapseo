import type { ReactNode } from "react";

import { AccountApiPanel } from "@/features/account-api/panel";
import { ACCOUNT_ACTIONS } from "@/features/account-api/tools";
import { listActiveKeys } from "@/features/account-api/keys";
import { grantScopesOf } from "@/platform/auth/agents/account-scopes";
import { createAccountKeyAction, revokeAccountKeyAction } from "@/features/account-api/actions";
import { auth } from "@/platform/auth/auth";
import { publicUrl } from "@/platform/config";
import { nowMs } from "@/platform/app-context";

const TOOLS = ACCOUNT_ACTIONS.map(({ name, scope, description }) => ({ name, scope, description }));
const ACTIONS = { create: createAccountKeyAction, revoke: revokeAccountKeyAction };

type KeyRow = Awaited<ReturnType<typeof listActiveKeys>>[number];

function keySummary(key: KeyRow) {
  return { id: key.id, name: key.name, prefix: key.prefix, scopes: grantScopesOf(key.scopes), createdAt: key.createdAt.toISOString(), lastUsedAt: key.lastUsedAt?.toISOString() ?? null };
}

export async function AccountApiContent({ accountId, children }: { accountId: string | null; children?: ReactNode }) {
  const [keys, session, base] = await Promise.all([accountId ? listActiveKeys(accountId) : [], auth(), publicUrl()]);
  const role = session?.user?.role;
  return (
    <AccountApiPanel
      accountKeys={keys.map(keySummary)}
      tools={TOOLS}
      base={base}
      canEdit={Boolean(accountId) && (role === "CLIENT_ADMIN" || role === "SUPER_ADMIN")}
      now={nowMs()}
      actions={ACTIONS}
    >
      {children}
    </AccountApiPanel>
  );
}
