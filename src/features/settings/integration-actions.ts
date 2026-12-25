"use server";

import { revalidatePath } from "next/cache";

import { provider as integrationProvider, type GroupId, type Provider } from "@/features/settings/integration-catalog";
import { userIsAdmin } from "@/features/admin/admin-access";
import { preferOwnAi } from "@/features/hosted/connect";
import { serverTranslation } from "@/platform/i18n/server";
import { askAi, isTextAi, textAiConfig } from "@/platform/ai/text";
import { readIntegration, removeIntegration, saveIntegration, type ConfigValues } from "@/platform/config";
import { requireUser } from "@/platform/auth/session";

export type IntegrationResult = { ok: boolean; message: string } | null;

const TEST = { system: "You check a connection. Answer with one word.", user: "Answer with the word: ready", maxTokens: 50 };

async function testAi(definition: Provider, input: ConfigValues): Promise<string | null> {
  const config = isTextAi(definition.id) ? textAiConfig(definition.id, input.apiKey, input.model) : null;
  const t = await serverTranslation("servidor.integracoes");
  if (!config) return t("desconhecida");
  const answer = await askAi(config, TEST);
  if (answer.ok) return null;
  const name = definition.name;
  if (answer.failure === "key") return t("chaveRecusada", { name });
  if (answer.failure === "model") return t("modeloDesconhecido", { name, model: config.model });
  return t("testeFalhou", { name, detail: answer.detail });
}

export async function saveIntegrationAction(group: GroupId, providerId: string, _: IntegrationResult, form: FormData): Promise<IntegrationResult> {
  await requireUser();
  const t = await serverTranslation("servidor.integracoes");
  if (!(await userIsAdmin())) return { ok: false, message: (await serverTranslation("servidor.conta"))("soAdmin") };
  const definition = integrationProvider(group, providerId);
  if (!definition) return { ok: false, message: t("desconhecida") };
  const saved = await readIntegration(group, providerId);
  const input: ConfigValues = {};
  for (const field of definition.fields) {
    const typed = String(form.get(field.id) ?? "").trim();
    input[field.id] = field.secret ? typed || saved?.[field.id] || "" : typed;
  }
  const missing = definition.fields.find((field) => !field.optional && !input[field.id]);
  if (missing) {
    const labels = await serverTranslation("app.telas.integrations");
    return { ok: false, message: t("preencha", { field: labels(`${group}.fields.${missing.id}.label`) }) };
  }
  const problem = group === "ai" ? await testAi(definition, input) : null;
  if (problem) return { ok: false, message: problem };
  await saveIntegration(group, providerId, input);
  if (group === "ai") await preferOwnAi(providerId);
  revalidatePath("/", "layout");
  return { ok: true, message: group === "ai" ? t("testado", { name: definition.name }) : t("salvo") };
}

export async function removeIntegrationAction(group: GroupId, providerId: string): Promise<void> {
  await requireUser();
  if (!(await userIsAdmin())) return;
  if (!integrationProvider(group, providerId)) return;
  await removeIntegration(group, providerId);
  revalidatePath("/", "layout");
}
