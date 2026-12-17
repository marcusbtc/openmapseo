"use server";

import { redirect } from "next/navigation";

import { requirePermission, requirePrimaryClient } from "@/features/team/scope";
import { context } from "@/platform/app-context";

import { keywordForm } from "./request";
import { researchKeywords } from "./store";

const FIELD_LIMIT = 400;

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.slice(0, FIELD_LIMIT) : "";
}

export async function runKeywordResearchAction(form: FormData): Promise<void> {
  const c = await context();
  await requirePermission("escrever");
  await requirePrimaryClient();
  const fields = { service: field(form, "service"), synonyms: field(form, "synonyms"), neighborhoods: field(form, "neighborhoods") };
  const query = new URLSearchParams({ service: fields.service, synonyms: fields.synonyms, neighborhoods: fields.neighborhoods });
  const prepared = await keywordForm(c?.accountId ?? null, c?.city ?? "", fields);
  if (prepared.request) {
    const result = await researchKeywords(c?.accountId ?? null, prepared.request);
    if (result.tipo === "falha") query.set("failed", result.motivo);
    if (result.tipo === "vazio") query.set("failed", "vazio");
  }
  redirect(`/app/keywords?${query.toString()}`);
}
