"use server";

import { revalidatePath } from "next/cache";

import { currentScope } from "@/features/team/scope";
import { can } from "@/platform/auth/roles";

import { CONNECTED_AGENTS_PATH } from "@/platform/auth/agents/paths";
import { grantOwner, revokeGrant } from "./store";

export async function revokeAgentAction(form: FormData): Promise<void> {
  const scope = await currentScope();
  if (!scope || !can(scope.papel, "gerirConta")) return;
  const grantId = String(form.get("id") ?? "").slice(0, 64);
  const owner = await grantOwner(scope.accountId, grantId);
  if (!owner || (owner !== scope.userId && !can(scope.papel, "gerirEquipe"))) return;
  await revokeGrant(grantId);
  revalidatePath(CONNECTED_AGENTS_PATH);
}
