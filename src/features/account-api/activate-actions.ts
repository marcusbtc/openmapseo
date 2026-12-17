"use server";

import { revalidatePath } from "next/cache";

import { roleOf } from "@/features/admin/role";
import { accessText, keyErrorText } from "@/features/account-api/key-messages";
import { createAccountKey, revokeAccountKey } from "@/features/account-api/keys";
import type { NewKeyResult, RevokeResult } from "@/features/account-api/actions";
import { PAYWALL_PATH } from "@/features/paywall/rule";
import { userHasPermission } from "@/features/team/scope";
import { signedInUser } from "@/platform/auth/session";

async function activationKeyManager(): Promise<{ accountId: string; userId: string } | { ok: false; message: string }> {
  const user = await signedInUser();
  if (!user) return { ok: false, message: await accessText("semConta") };
  const role = roleOf(user.email);
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, message: await accessText("soDonoChaves") };
  if (!(await userHasPermission(user.id, "gerirConta"))) return { ok: false, message: await accessText("soGerenteChaves") };
  return { accountId: user.accountId, userId: user.id };
}

export async function createActivationKeyAction(form: FormData): Promise<NewKeyResult> {
  const manager = await activationKeyManager();
  if (!("accountId" in manager)) return manager;
  const created = await createAccountKey(manager.accountId, manager.userId, form.get("name"), form.getAll("scopes"));
  if (!created.ok) return { ok: false, message: await keyErrorText(created.code) };
  revalidatePath(PAYWALL_PATH);
  return created;
}

export async function revokeActivationKeyAction(id: string): Promise<RevokeResult> {
  const manager = await activationKeyManager();
  if (!("accountId" in manager)) return manager;
  const revoked = await revokeAccountKey(manager.accountId, String(id));
  revalidatePath(PAYWALL_PATH);
  return revoked ? { ok: true } : { ok: false, message: await accessText("chaveInativa") };
}
