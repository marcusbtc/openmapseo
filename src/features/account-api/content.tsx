import type { ReactNode } from "react";

import { AccountApiPanel } from "@/features/account-api/panel";
import { ACCOUNT_ACTIONS } from "@/features/account-api/tools";
import { listActiveKeys } from "@/features/account-api/keys";
import { grantScopesOf } from "@/features/account-api/scopes";
import { createAccountKeyAction, revokeAccountKeyAction } from "@/features/account-api/actions";
import { createActivationKeyAction, revokeActivationKeyAction } from "@/features/account-api/activate-actions";
import { auth } from "@/platform/auth/auth";
import { publicUrl } from "@/platform/config";
import { nowMs } from "@/platform/app-context";
import { actionOpenWhileLocked } from "@/platform/selling/account";

const TOOLS = ACCOUNT_ACTIONS.map(({ name, scope, description }) => ({ name, scope, description }));
const ACTIONS = { create: createAccountKeyAction, revoke: revokeAccountKeyAction };
const ACTIVATION_TOOLS = TOOLS.filter((tool) => actionOpenWhileLocked(tool.name));
const ACTIVATION_ACTIONS = { create: createActivationKeyAction, revoke: revokeActivationKeyAction };

type KeyRow = Awaited<ReturnType<typeof listActiveKeys>>[number];

function keySummary(key: KeyRow) {
  return { id: key.id, name: key.name, prefix: key.prefix, scopes: grantScopesOf(key.scopes), createdAt: key.createdAt.toISOString(), lastUsedAt: key.lastUsedAt?.toISOString() ?? null };
}

export async function ActivationApiContent({ accountId, canEdit, now }: { accountId: string; canEdit: boolean; now: number }) {
  const [keys, base] = await Promise.all([listActiveKeys(accountId), publicUrl()]);
  return <AccountApiPanel accountKeys={keys.map(keySummary)} tools={ACTIVATION_TOOLS} base={base} canEdit={canEdit} now={now} actions={ACTIVATION_ACTIONS} createButton="oml-btn2" />;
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
