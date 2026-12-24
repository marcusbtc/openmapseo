import type { ReactNode } from "react";

import { AccountApiPanel } from "@/features/account-api/panel";
import { ACCOUNT_ACTIONS } from "@/features/account-api/tools";
import { scopesOf } from "@/features/account-api/scopes";
import { createAccountKeyAction, revokeAccountKeyAction } from "@/features/account-api/actions";
import { createActivationKeyAction, revokeActivationKeyAction } from "@/features/account-api/activate-actions";
import { actionOpenWhileLocked } from "@/features/paywall/rule";
import { auth } from "@/platform/auth/auth";
import { publicUrl } from "@/platform/config";
import { prisma } from "@/platform/db/prisma";
import { nowMs } from "@/platform/app-context";

const TOOLS = ACCOUNT_ACTIONS.map(({ name, scope, description }) => ({ name, scope, description }));
const ACTIONS = { create: createAccountKeyAction, revoke: revokeAccountKeyAction };
const ACTIVATION_TOOLS = TOOLS.filter((tool) => actionOpenWhileLocked(tool.name));
const ACTIVATION_ACTIONS = { create: createActivationKeyAction, revoke: revokeActivationKeyAction };

function activeKeys(accountId: string | null) {
  if (!accountId) return Promise.resolve([]);
  return prisma.accountApiKey.findMany({
    where: { accountId, revokedAt: null },
    orderBy: { createdAt: "desc" },
    select: { id: true, name: true, prefix: true, scopes: true, createdAt: true, lastUsedAt: true },
  });
}

type KeyRow = Awaited<ReturnType<typeof activeKeys>>[number];

function keySummary(key: KeyRow) {
  return { id: key.id, name: key.name, prefix: key.prefix, scopes: scopesOf(key), createdAt: key.createdAt.toISOString(), lastUsedAt: key.lastUsedAt?.toISOString() ?? null };
}

export async function ActivationApiContent({ accountId, canEdit, now }: { accountId: string; canEdit: boolean; now: number }) {
  const [keys, base] = await Promise.all([activeKeys(accountId), publicUrl()]);
  return <AccountApiPanel accountKeys={keys.map(keySummary)} tools={ACTIVATION_TOOLS} base={base} canEdit={canEdit} now={now} actions={ACTIVATION_ACTIONS} createButton="oml-btn2" />;
}

export async function AccountApiContent({ accountId, children }: { accountId: string | null; children?: ReactNode }) {
  const [keys, session, base] = await Promise.all([activeKeys(accountId), auth(), publicUrl()]);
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
