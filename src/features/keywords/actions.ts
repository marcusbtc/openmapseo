"use server";

import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import { hasBusiness } from "@/features/businesses/main-id";
import { businessForAction } from "@/features/businesses/scoped-business";
import { can } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";

import { isOnlineSearch, keywordForm } from "./request";
import { researchKeywords, researchRelated } from "./store";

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

async function preparedSearch(form: FormData) {
  const fields = { market: field(form, "market"), country: field(form, "country"), service: field(form, "service"), synonyms: field(form, "synonyms"), neighborhoods: field(form, "neighborhoods") };
  const { accountId, businessId } = await searchOwner(field(form, BUSINESS_PARAM), fields.market);
  const prepared = await keywordForm(accountId, businessId, fields, await getLocale());
  const query = new URLSearchParams({ market: prepared.market, service: fields.service, synonyms: fields.synonyms });
  if (prepared.market === "online") query.set("country", prepared.country);
  else query.set("neighborhoods", fields.neighborhoods);
  if (businessId) query.set(BUSINESS_PARAM, businessId);
  return { accountId, request: prepared.request, query };
}

function openResult(query: URLSearchParams): never {
  revalidatePath("/app", "layout");
  redirect(`/app/keywords?${query.toString()}`);
}

export async function runKeywordResearchAction(form: FormData): Promise<void> {
  const { accountId, request, query } = await preparedSearch(form);
  if (request) {
    const result = await researchKeywords(accountId, request);
    if (result.tipo === "falha") query.set("failed", result.motivo);
    if (result.tipo === "vazio") query.set("failed", "vazio");
  }
  openResult(query);
}

export async function runRelatedKeywordsAction(form: FormData): Promise<void> {
  const { accountId, request, query } = await preparedSearch(form);
  if (request) {
    const result = await researchRelated(accountId, request);
    if (!result.ok && result.code !== "base") query.set("more", result.code);
  }
  openResult(query);
}
