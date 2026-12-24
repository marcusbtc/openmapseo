"use server";

import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import { hasBusiness } from "@/features/businesses/main-id";
import { businessForAction } from "@/features/businesses/scoped-business";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";

import { isOnlineSearch, keywordForm } from "./request";
import { researchKeywords } from "./store";

const FIELD_LIMIT = 400;

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.slice(0, FIELD_LIMIT) : "";
}

async function searchOwner(businessId: string, market: string): Promise<{ accountId: string; businessId: string | null }> {
  if (!businessId && isOnlineSearch(market)) {
    const scope = await currentScope();
    if (scope && can(scope.papel, "escrever") && !(await hasBusiness(scope.accountId))) return { accountId: scope.accountId, businessId: null };
  }
  const { accountId, business } = await businessForAction(businessId, "escrever");
  return { accountId, businessId: business.id };
}

export async function runKeywordResearchAction(form: FormData): Promise<void> {
  const fields = { market: field(form, "market"), country: field(form, "country"), service: field(form, "service"), synonyms: field(form, "synonyms"), neighborhoods: field(form, "neighborhoods") };
  const { accountId, businessId } = await searchOwner(field(form, BUSINESS_PARAM), fields.market);
  const prepared = await keywordForm(accountId, businessId, fields, await getLocale());
  const query = new URLSearchParams({ market: prepared.market, service: fields.service, synonyms: fields.synonyms });
  if (prepared.market === "online") query.set("country", prepared.country);
  else query.set("neighborhoods", fields.neighborhoods);
  if (businessId) query.set(BUSINESS_PARAM, businessId);
  if (prepared.request) {
    const result = await researchKeywords(accountId, prepared.request);
    if (result.tipo === "falha") query.set("failed", result.motivo);
    if (result.tipo === "vazio") query.set("failed", "vazio");
  }
  redirect(`/app/keywords?${query.toString()}`);
}
