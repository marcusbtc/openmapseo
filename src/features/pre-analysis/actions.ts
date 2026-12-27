"use server";

import { hasPermission } from "@/features/team/scope";
import { generateFromReadings, requestOf } from "@/features/pre-analysis";
import type { BusinessMatch } from "@/features/pre-analysis/business-search";
import { preAnalysisCopy } from "@/features/pre-analysis/copy";
import { searchLanguageOf } from "@/features/pre-analysis/dataforseo";
import { resolvePlace, searchAccountBusinesses, writeAccountPreAnalysis } from "@/features/pre-analysis/store";
import type { LivePreAnalysisCode } from "@/features/pre-analysis/real";
import type { GenerationResult } from "@/features/pre-analysis/view";
import { documentBrand } from "@/features/reports/brand/brand";
import { requireUser } from "@/platform/auth/session";
import { currentLanguage } from "@/platform/i18n/server";

const ERROR_KEYS: Record<LivePreAnalysisCode, string> = {
  invalido: "errors.invalid",
  repetida: "errors.repeated",
  sem_acesso: "errors.noAccess",
  nao_achou: "errors.notFound",
  api: "errors.api",
  demorou: "errors.slow",
};

const PLACE_ERRORS = { invalid: "errors.placeId", unresolved: "errors.shortLink", no_id: "errors.noId" } as const;

function pdfBase64(pdf: Uint8Array): string {
  return Buffer.from(pdf).toString("base64");
}

function fieldsOf(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

function placeText(fields: Record<string, unknown>): string {
  const value = typeof fields.place === "string" ? fields.place : typeof fields.placeId === "string" ? fields.placeId : "";
  return value.slice(0, 2000);
}

export async function generatePreAnalysis(raw: unknown, key: unknown): Promise<GenerationResult> {
  const user = await requireUser();
  const copy = preAnalysisCopy(await currentLanguage());
  const { t } = copy;
  if (!(await hasPermission("escrever"))) return { ok: false, message: t("errors.role") };
  const fields = fieldsOf(raw);
  const place = await resolvePlace(placeText(fields));
  if (!place.ok) return { ok: false, message: t(PLACE_ERRORS[place.code]) };
  const read = requestOf({ placeId: place.id, profundidade: fields.profundidade, esconderPendencias: fields.esconderPendencias });
  if (!read.ok) return { ok: false, message: t("errors.placeId") };
  if (typeof key !== "string") return { ok: false, message: t(ERROR_KEYS.invalido) };
  const r = await writeAccountPreAnalysis(user.accountId, read.request, key, searchLanguageOf(copy.locale), async (readings) => generateFromReadings(read.request, readings, await documentBrand(user.accountId, copy.locale), copy));
  if (!r.ok) {
    if (r.codigo === "saldo") return { ok: false, message: t("errors.balance", { price: r.price, balance: r.balance }) };
    return { ok: false, message: t(ERROR_KEYS[r.codigo]) };
  }
  return { ok: true, view: r.document.view, pdfBase64: pdfBase64(r.document.pdf), ...(r.snapshotId ? { snapshotId: r.snapshotId } : {}) };
}

export type BusinessSearchAnswer = { ok: true; matches: BusinessMatch[]; charged: number } | { ok: false; message: string };

const SEARCH_ERRORS = { invalid: "search.errors.invalid", no_access: "errors.noAccess", api: "errors.api" } as const;

export async function searchPreAnalysisBusinesses(raw: unknown, key: unknown): Promise<BusinessSearchAnswer> {
  const user = await requireUser();
  const { t } = preAnalysisCopy(await currentLanguage());
  if (!(await hasPermission("escrever"))) return { ok: false, message: t("errors.role") };
  const fields = fieldsOf(raw);
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const found = await searchAccountBusinesses(user.accountId, { name: text(fields.name), city: text(fields.city), country: text(fields.country) }, text(key));
  if (found.ok) return found;
  if (found.code === "balance") return { ok: false, message: t("search.errors.balance", { price: found.price, balance: found.balance }) };
  return { ok: false, message: t(SEARCH_ERRORS[found.code]) };
}
