"use server";

import { redirect } from "next/navigation";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import { businessForAction } from "@/features/businesses/scoped-business";

import { keywordForm } from "./request";
import { researchKeywords } from "./store";

const FIELD_LIMIT = 400;

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.slice(0, FIELD_LIMIT) : "";
}

export async function runKeywordResearchAction(form: FormData): Promise<void> {
  const { accountId, business } = await businessForAction(field(form, BUSINESS_PARAM), "escrever");
  const fields = { service: field(form, "service"), synonyms: field(form, "synonyms"), neighborhoods: field(form, "neighborhoods") };
  const query = new URLSearchParams({ service: fields.service, synonyms: fields.synonyms, neighborhoods: fields.neighborhoods, [BUSINESS_PARAM]: business.id });
  const prepared = await keywordForm(accountId, business.id, fields);
  if (prepared.request) {
    const result = await researchKeywords(accountId, prepared.request);
    if (result.tipo === "falha") query.set("failed", result.motivo);
    if (result.tipo === "vazio") query.set("failed", "vazio");
  }
  redirect(`/app/keywords?${query.toString()}`);
}
