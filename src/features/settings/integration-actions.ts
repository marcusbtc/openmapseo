"use server";

import { revalidatePath } from "next/cache";

import { readConfig, testWhatsapp } from "@/features/alerts/whatsapp";
import { provider as integrationProvider, type GroupId } from "@/features/settings/integration-catalog";
import { userIsAdmin } from "@/features/admin/admin-access";
import { serverTranslation } from "@/platform/i18n/server";
import type { Translate } from "@/platform/i18n/translator";
import { readIntegration, saveIntegration, type ConfigValues } from "@/platform/config";
import { requireUser } from "@/platform/auth/session";

export type IntegrationResult = { ok: boolean; message: string } | null;

async function checkWhatsapp(values: ConfigValues, t: Translate): Promise<string> {
  const config = readConfig(values);
  if (!config) return t("whatsappIncompleto");
  const result = await testWhatsapp(fetch, config);
  return t(`whatsapp.${result.codigo}`, { state: result.estado ?? "" });
}

async function checkIntegration(group: GroupId, values: ConfigValues, t: Translate): Promise<string> {
  if (group === "whatsapp") return checkWhatsapp(values, t);
  return t("salvo");
}

export async function saveIntegrationAction(group: GroupId, providerId: string, _: IntegrationResult, form: FormData): Promise<IntegrationResult> {
  await requireUser();
  const t = await serverTranslation("servidor.integracoes");
  if (!(await userIsAdmin())) return { ok: false, message: (await serverTranslation("servidor.conta"))("soAdmin") };
  const definition = integrationProvider(group, providerId);
  if (!definition) return { ok: false, message: t("desconhecida") };
  const input: ConfigValues = {};
  for (const field of definition.fields) {
    input[field.id] = String(form.get(field.id) ?? "");
  }
  const missing = definition.fields.find((field) => !field.optional && !field.secret && !input[field.id].trim());
  if (missing) return { ok: false, message: t("preencha", { field: missing.label }) };
  await saveIntegration(group, providerId, input);
  const saved = await readIntegration(group, providerId);
  const missingSecret = definition.fields.find((field) => !field.optional && field.secret && !saved?.[field.id]);
  if (missingSecret) return { ok: false, message: t("preencha", { field: missingSecret.label }) };
  revalidatePath("/", "layout");
  try {
    return { ok: true, message: await checkIntegration(group, saved!, t) };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : t("semTeste") };
  }
}
