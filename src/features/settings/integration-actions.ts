"use server";

import { revalidatePath } from "next/cache";

import { provider as integrationProvider, type GroupId } from "@/features/settings/integration-catalog";
import { userIsAdmin } from "@/features/admin/admin-access";
import { serverTranslation } from "@/platform/i18n/server";
import { readIntegration, saveIntegration, type ConfigValues } from "@/platform/config";
import { requireUser } from "@/platform/auth/session";

export type IntegrationResult = { ok: boolean; message: string } | null;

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
  return { ok: true, message: t("salvo") };
}
