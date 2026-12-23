"use server";

import { revalidatePath } from "next/cache";

import { businessForAction } from "@/features/businesses/scoped-business";
import { runLimitedAudit, type AuditFailure } from "@/features/site-audit/run";

export type RunState = { ok: boolean; erro: AuditFailure | "plano" | "espera" | "falhou" | null; em: number };

async function auditTarget(form: FormData) {
  try {
    return await businessForAction(form?.get("profileId"));
  } catch {
    return null;
  }
}

export async function runAuditAction(_before: RunState | null, form: FormData): Promise<RunState> {
  const target = await auditTarget(form);
  if (!target) return { ok: false, erro: "plano", em: Date.now() };
  try {
    const r = await runLimitedAudit(target.accountId, target.business.id);
    if (!r.ok) return { ok: false, erro: r.erro, em: Date.now() };
    revalidatePath("/app/site-audit");
    return { ok: true, erro: null, em: Date.now() };
  } catch (e) {
    console.error("[site-audit]", e instanceof Error ? e.message : e);
    return { ok: false, erro: "falhou", em: Date.now() };
  }
}
