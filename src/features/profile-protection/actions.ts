"use server";

import { revalidatePath } from "next/cache";

import { can, sees, type Permission } from "@/platform/auth/roles";
import { currentScope, type Scope } from "@/features/team/scope";
import { db } from "@/platform/db/db";

import { disableProtection, enableProtection, keepChange, restoreChange, setAutoRestore } from "./service";
import { checkProtectionNow } from "./checks";

export type ProtectionActionResult =
  | { ok: true; charged?: number; status?: string; patched?: boolean; changes?: number }
  | { ok: false; code: string; detail?: string | null; needed?: number; balance?: number };

const ROUTE = "/app/profile-protection";

async function allowed(permission: Permission, profileId: unknown): Promise<Scope | { ok: false; code: string }> {
  const scope = await currentScope();
  if (!scope) return { ok: false, code: "failed" };
  if (!can(scope.role, permission)) return { ok: false, code: "role" };
  if (typeof profileId !== "string" || !sees(scope.profiles, profileId)) return { ok: false, code: "no_profile" };
  return scope;
}

function refresh(profileId: string) {
  revalidatePath(ROUTE);
  revalidatePath(`${ROUTE}/${profileId}`);
  revalidatePath("/app/alerts");
}

function failure(r: { ok: false; code: string; detail?: string | null; needed?: number; balance?: number }): ProtectionActionResult {
  return { ok: false, code: r.code, ...(r.detail !== undefined ? { detail: r.detail } : {}), ...(r.needed !== undefined ? { needed: r.needed, balance: r.balance } : {}) };
}

export async function enableProtectionAction(profileId: string, autoRestore: boolean): Promise<ProtectionActionResult> {
  const scope = await allowed("gerirConta", profileId);
  if ("ok" in scope) return scope;
  const r = await enableProtection(scope.accountId, profileId, { autoRestore: autoRestore === true });
  refresh(profileId);
  return r.ok ? { ok: true, charged: r.charged } : failure(r);
}

export async function setAutoRestoreAction(profileId: string, on: boolean): Promise<ProtectionActionResult> {
  const scope = await allowed("gerirConta", profileId);
  if ("ok" in scope) return scope;
  const r = await setAutoRestore(scope.accountId, profileId, on === true);
  refresh(profileId);
  return r.ok ? { ok: true, charged: r.charged } : failure(r);
}

export async function disableProtectionAction(profileId: string): Promise<ProtectionActionResult> {
  const scope = await allowed("gerirConta", profileId);
  if ("ok" in scope) return scope;
  const r = await disableProtection(scope.accountId, profileId);
  refresh(profileId);
  return r.ok ? { ok: true } : failure(r);
}

export async function checkProtectionNowAction(profileId: string): Promise<ProtectionActionResult> {
  const scope = await allowed("gerirConta", profileId);
  if ("ok" in scope) return scope;
  const r = await checkProtectionNow(scope.accountId, profileId);
  refresh(profileId);
  if (!r.ok) return failure(r);
  return r.summary.error ? { ok: false, code: r.summary.error } : { ok: true, changes: r.summary.changes };
}

export async function checkAllNowAction(): Promise<ProtectionActionResult> {
  const scope = await currentScope();
  if (!scope) return { ok: false, code: "failed" };
  if (!can(scope.role, "gerirConta")) return { ok: false, code: "role" };
  const rows = await db.profileProtection.findMany({ where: { accountId: scope.accountId, status: "on" }, select: { profileId: true } });
  let changes = 0;
  let checked = 0;
  let last: string | null = null;
  for (const { profileId } of rows.filter((r) => sees(scope.profiles, r.profileId))) {
    const r = await checkProtectionNow(scope.accountId, profileId);
    if (r.ok && !r.summary.error) {
      checked += 1;
      changes += r.summary.changes;
    } else last = r.ok ? r.summary.error : r.code;
  }
  revalidatePath(ROUTE);
  revalidatePath("/app/alerts");
  if (!checked && last) return { ok: false, code: last };
  return { ok: true, changes };
}

async function changeScope(changeId: unknown): Promise<{ scope: Scope; profileId: string } | { ok: false; code: string }> {
  const scope = await currentScope();
  if (!scope) return { ok: false, code: "failed" };
  if (!can(scope.role, "escrever")) return { ok: false, code: "role" };
  if (typeof changeId !== "string") return { ok: false, code: "no_profile" };
  const change = await db.profileChange.findFirst({ where: { id: changeId, accountId: scope.accountId }, select: { profileId: true } });
  if (!change || !sees(scope.profiles, change.profileId)) return { ok: false, code: "no_profile" };
  return { scope, profileId: change.profileId };
}

export async function restoreChangeAction(changeId: string): Promise<ProtectionActionResult> {
  const found = await changeScope(changeId);
  if ("ok" in found) return found;
  const r = await restoreChange(found.scope.accountId, changeId, "owner");
  refresh(found.profileId);
  return r.ok ? { ok: true, status: r.status, patched: r.patched } : failure(r);
}

export async function keepChangeAction(changeId: string): Promise<ProtectionActionResult> {
  const found = await changeScope(changeId);
  if ("ok" in found) return found;
  const r = await keepChange(found.scope.accountId, changeId, "owner");
  refresh(found.profileId);
  return r.ok ? { ok: true, status: r.status, patched: r.patched } : failure(r);
}
