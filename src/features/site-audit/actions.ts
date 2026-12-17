"use server";

import { revalidatePath } from "next/cache";

import { writerAccount } from "@/platform/auth/app-session";
import { runLimitedAudit, type AuditFailure } from "@/features/site-audit/run";

export type RunState = { ok: boolean; erro: AuditFailure | "plano" | "espera" | "falhou" | null; em: number };

export async function runAuditAction(_before: RunState | null): Promise<RunState> {
  let accountId: string;
  try {
    ({ accountId } = await writerAccount());
  } catch {
    return { ok: false, erro: "plano", em: Date.now() };
  }
  try {
    const r = await runLimitedAudit(accountId);
    if (!r.ok) return { ok: false, erro: r.erro, em: Date.now() };
    revalidatePath("/app/site-audit");
    return { ok: true, erro: null, em: Date.now() };
  } catch (e) {
    console.error("[site-audit]", e instanceof Error ? e.message : e);
    return { ok: false, erro: "falhou", em: Date.now() };
  }
}
