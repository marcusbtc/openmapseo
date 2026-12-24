"use server";

import { revalidatePath } from "next/cache";

import { can, sees } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";

import { createProposal, revokeProposalLink, type CreateFailure, type ProposalSummary } from "./store";

export type ProposalAnswer = { ok: true; proposal: ProposalSummary } | { ok: false; code: CreateFailure | "role" | "not_found" };

function text(raw: Record<string, unknown>, key: string): string {
  return typeof raw[key] === "string" ? (raw[key] as string) : "";
}

export async function createProposalAction(input: unknown): Promise<ProposalAnswer> {
  const scope = await currentScope();
  if (!scope || !can(scope.papel, "escrever")) return { ok: false, code: "role" };
  const raw = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const source = text(raw, "source");
  const profileId = source.startsWith("profile:") ? source.slice("profile:".length) : null;
  const preAnalysisId = source.startsWith("pre:") ? source.slice("pre:".length) : null;
  if (profileId && !sees(scope.perfis, profileId)) return { ok: false, code: "no_profile" };
  const done = await createProposal(scope.accountId, {
    profileId,
    preAnalysisId,
    prospectName: text(raw, "prospectName"),
    language: text(raw, "language"),
    hideOpenItems: raw.hideItems === "on",
    offer: { planName: text(raw, "planName"), price: text(raw, "price"), period: text(raw, "period"), includes: text(raw, "includes"), notes: text(raw, "notes"), validUntil: text(raw, "validUntil") },
  });
  if (done.ok) revalidatePath("/app/prospect-proposals");
  return done;
}

export async function revokeProposalLinkAction(id: string): Promise<ProposalAnswer> {
  const scope = await currentScope();
  if (!scope || !can(scope.papel, "escrever")) return { ok: false, code: "role" };
  const done = typeof id === "string" ? await revokeProposalLink(scope.accountId, id, scope.perfis) : null;
  if (!done) return { ok: false, code: "not_found" };
  revalidatePath("/app/prospect-proposals");
  return { ok: true, proposal: done };
}
