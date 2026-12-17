"use server";

import { hasPermission } from "@/features/team/scope";
import { gerarDeLeituras, pedidoDe } from "@/features/pre-analysis";
import { preAnalysisCopy } from "@/features/pre-analysis/copy";
import { searchLanguageOf } from "@/features/pre-analysis/dataforseo";
import { readAccountPreAnalysis } from "@/features/pre-analysis/store";
import type { LivePreAnalysisCode } from "@/features/pre-analysis/real";
import type { GenerationResult } from "@/features/pre-analysis/view";
import { documentBrand } from "@/features/reports/brand";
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

function pdfBase64(pdf: Uint8Array): string {
  return Buffer.from(pdf).toString("base64");
}

export async function generatePreAnalysis(raw: unknown, key: unknown): Promise<GenerationResult> {
  const user = await requireUser();
  const copy = preAnalysisCopy(await currentLanguage());
  const { t } = copy;
  const read = pedidoDe(raw);
  if (!read.ok) return { ok: false, mensagem: t("errors.placeId") };
  if (!(await hasPermission("escrever"))) return { ok: false, mensagem: t("errors.role") };
  if (typeof key !== "string") return { ok: false, mensagem: t(ERROR_KEYS.invalido) };
  const r = await readAccountPreAnalysis(user.accountId, read.pedido, key, searchLanguageOf(copy.locale));
  if (!r.ok) {
    if (r.codigo === "saldo") return { ok: false, mensagem: t("errors.balance", { price: r.preco, balance: r.saldo }) };
    return { ok: false, mensagem: t(ERROR_KEYS[r.codigo]) };
  }
  const generated = gerarDeLeituras(read.pedido, r.readings, await documentBrand(user.accountId, copy.locale), copy);
  return { ok: true, vista: generated.vista, pdfBase64: pdfBase64(generated.pdf) };
}
