"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { writerAccount } from "@/platform/auth/app-session";
import { requirePermission } from "@/features/team/scope";

import { isWebhookKind } from "./events";
import { createEndpoint, deleteEndpoint, eventsFrom, rotateSecret, testEndpoint, TESTS_PER_HOUR, updateEndpoint } from "./store";

const WEBHOOKS_ROUTE = "/app/alerts/webhooks";
const ALERTS_ROUTE = "/app/alerts";

export type WebhookActionResult = { ok: boolean; message: string; secret?: string | null };
type Texts = Awaited<ReturnType<typeof getTranslations<"app.webhooks">>>;

const ADDRESS_PROBLEMS = ["dns", "private", "https", "url"] as const;
const isAddressProblem = (code: string): code is (typeof ADDRESS_PROBLEMS)[number] => (ADDRESS_PROBLEMS as readonly string[]).includes(code);

async function account(): Promise<string> {
  await requirePermission("gerirConta");
  return (await writerAccount()).accountId;
}

async function guarded(run: (accountId: string, t: Texts) => Promise<WebhookActionResult>): Promise<WebhookActionResult> {
  const t = await getTranslations("app.webhooks");
  let accountId: string;
  try {
    accountId = await account();
  } catch {
    return { ok: false, message: t("err.noAccess") };
  }
  try {
    const result = await run(accountId, t);
    revalidatePath(WEBHOOKS_ROUTE);
    revalidatePath(ALERTS_ROUTE);
    return result;
  } catch {
    return { ok: false, message: t("err.save") };
  }
}

async function testDelivery(accountId: string, id: string, t: Texts): Promise<WebhookActionResult> {
  const delivery = await testEndpoint(accountId, id, { title: t("testTitle"), lines: [t("testBody")], link: null });
  if (!delivery) return { ok: false, message: t("err.missing") };
  if (delivery === "limit") return { ok: false, message: t("err.testLimit", { max: TESTS_PER_HOUR }) };
  if (delivery.status === "delivered") return { ok: true, message: t("testOk", { code: delivery.responseCode ?? 0 }) };
  const code = delivery.error ?? "";
  return { ok: false, message: t("testFailed", { reason: isAddressProblem(code) ? t(`err.${code}`) : code }) };
}

export async function addWebhookAction(_: WebhookActionResult | null, form: FormData): Promise<WebhookActionResult> {
  return guarded(async (accountId, t) => {
    const kind = form.get("kind");
    if (!isWebhookKind(kind)) return { ok: false, message: t("err.url") };
    const created = await createEndpoint(accountId, { kind, url: String(form.get("url") ?? ""), name: String(form.get("name") ?? ""), events: form.getAll("events") });
    if (!created.ok) return { ok: false, message: t(`err.${created.code}`) };
    const tested = await testDelivery(accountId, created.endpoint.id, t);
    return { ok: tested.ok, message: `${created.secret ? t("addedWithSecret") : t("added")} ${tested.message}`, secret: created.secret };
  });
}

export async function saveWebhookAction(id: string, change: { active?: boolean; events?: string[] }): Promise<WebhookActionResult> {
  return guarded(async (accountId, t) => {
    const updated = await updateEndpoint(accountId, id, { ...(typeof change.active === "boolean" ? { active: change.active } : {}), ...(change.events ? { events: eventsFrom(change.events) } : {}) });
    return updated ? { ok: true, message: t("saved") } : { ok: false, message: t("err.missing") };
  });
}

export async function testWebhookAction(id: string): Promise<WebhookActionResult> {
  return guarded((accountId, t) => testDelivery(accountId, id, t));
}

export async function rotateWebhookSecretAction(id: string): Promise<WebhookActionResult> {
  return guarded(async (accountId, t) => {
    const secret = await rotateSecret(accountId, id);
    return secret ? { ok: true, message: t("rotated"), secret } : { ok: false, message: t("err.missing") };
  });
}

export async function deleteWebhookAction(id: string): Promise<WebhookActionResult> {
  return guarded(async (accountId, t) => ((await deleteEndpoint(accountId, id)) ? { ok: true, message: t("deleted") } : { ok: false, message: t("err.missing") }));
}
