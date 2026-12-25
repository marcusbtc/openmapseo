"use server";

import { revalidatePath } from "next/cache";

import { getAppSession } from "@/platform/auth/app-session";
import { accessText, keyErrorText } from "@/features/account-api/key-messages";
import { createAccountKey, revokeAccountKey } from "@/features/account-api/keys";
import { auth } from "@/platform/auth/auth";
import { hasPermission } from "@/features/team/scope";

export type NewKeyResult = { ok: true; key: string; prefix: string } | { ok: false; message: string };
export type RevokeResult = { ok: boolean; message?: string };

async function keyManager(): Promise<{ accountId: string; userId: string } | { ok: false; message: string }> {
  const [appSession, session] = await Promise.all([getAppSession(), auth()]);
  if (!appSession.accountId) return { ok: false, message: await accessText("semConta") };
  const user = session?.user;
  if (user?.role !== "CLIENT_ADMIN" && user?.role !== "SUPER_ADMIN") return { ok: false, message: await accessText("soDonoChaves") };
  if (!(await hasPermission("gerirConta"))) return { ok: false, message: await accessText("soGerenteChaves") };
  return { accountId: appSession.accountId, userId: user.id };
}

export async function createAccountKeyAction(form: FormData): Promise<NewKeyResult> {
  const manager = await keyManager();
  if (!("accountId" in manager)) return manager;
  const created = await createAccountKey(manager.accountId, manager.userId, form.get("name"), form.getAll("scopes"));
  if (!created.ok) return { ok: false, message: await keyErrorText(created.code) };
  revalidatePath("/app/connections");
  return created;
}

export async function revokeAccountKeyAction(id: string): Promise<RevokeResult> {
  const manager = await keyManager();
  if (!("accountId" in manager)) return manager;
  const revoked = await revokeAccountKey(manager.accountId, String(id));
  revalidatePath("/app/connections");
  return revoked ? { ok: true } : { ok: false, message: await accessText("chaveInativa") };
}
