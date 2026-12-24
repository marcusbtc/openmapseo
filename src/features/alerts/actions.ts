"use server";

import { revalidatePath } from "next/cache";

import { writerAccount } from "@/platform/auth/app-session";
import { NO_CREDITS } from "@/features/alerts/email-charge";
import { withEmailForm, withTriggersForm, type Preferences } from "@/features/alerts/preferences";
import { checkAlertsNow, testAlertsNow } from "@/features/alerts/run-now";
import { readAccountPreferences, saveAccountPreferences, markRead, ALERTS_ROUTE } from "@/features/alerts/service";
import { requirePermission } from "@/features/team/scope";

import type { SettingsResult } from "@/features/settings/actions";
import { currentLanguage, errorText, serverTranslation } from "@/platform/i18n/server";

const texts = () => serverTranslation("servidor.alertas");

async function failed(e: unknown): Promise<SettingsResult> {
  const text = await errorText(e);
  return { ok: false, message: text ? text.slice(0, 200) : (await texts())("falhou") };
}

async function list(items: string[]): Promise<string> {
  return new Intl.ListFormat(await currentLanguage(), { type: "conjunction" }).format(items);
}

async function saved(accountId: string, change: (current: Preferences) => Preferences): Promise<SettingsResult> {
  await saveAccountPreferences(accountId, change(await readAccountPreferences(accountId)));
  revalidatePath(ALERTS_ROUTE);
  return { ok: true, message: (await texts())("salvo") };
}

export async function saveAlertsAction(_: SettingsResult, f: FormData): Promise<SettingsResult> {
  try {
    await requirePermission("gerirConta");
    const { accountId } = await writerAccount();
    return await saved(accountId, (current) => withTriggersForm(current, f));
  } catch (e) {
    return await failed(e);
  }
}

export async function saveEmailAction(_: SettingsResult, f: FormData): Promise<SettingsResult> {
  try {
    await requirePermission("gerirConta");
    const { accountId } = await writerAccount();
    return await saved(accountId, (current) => withEmailForm(current, f));
  } catch (e) {
    return await failed(e);
  }
}

export async function checkNowAction(_: SettingsResult, _f: FormData): Promise<SettingsResult> {
  try {
    await requirePermission("gerirConta");
    const { accountId } = await writerAccount();
    const t = await texts();
    const checked = await checkAlertsNow(accountId);
    if (!checked.ok) return { ok: false, message: t("acabouConferir") };
    const r = checked.watch;
    revalidatePath(ALERTS_ROUTE);
    if (!r.perfis) return { ok: false, message: t("semEmpresa") };
    if (!r.lidos) return { ok: false, message: r.errors[0] ?? t("googleFalhou") };
    const queue = r.perfis > r.tentados ? ` ${t("fila", { n: r.perfis - r.tentados })}` : "";
    const base = `${t("conferido", { checked: r.lidos, attempted: r.tentados, added: r.novos })}${queue}`;
    const delivery = r.sent.length ? ` ${t("enviadoPor", { channels: await list(r.sent) })}` : "";
    const spent = r.charged ? ` ${t("creditsUsed", { n: r.charged })}` : "";
    const notice = r.errors.length ? ` ${r.errors[0] === NO_CREDITS ? t("semSaldo") : t("atencao", { error: r.errors[0] })}` : "";
    return { ok: true, message: `${base}${delivery}${spent}${notice}` };
  } catch (e) {
    return await failed(e);
  }
}

export async function testAlertsAction(_: SettingsResult, _f: FormData): Promise<SettingsResult> {
  try {
    await requirePermission("gerirConta");
    const { accountId } = await writerAccount();
    const t = await texts();
    const tested = await testAlertsNow(accountId);
    if (!tested.ok) return { ok: false, message: t("acabouTestar") };
    const r = tested.sent;
    revalidatePath(ALERTS_ROUTE);
    if (!r.to) return { ok: false, message: t("semCanal") };
    if (r.errors.includes(NO_CREDITS)) return { ok: false, message: t("semSaldo") };
    if (!r.channels.length) return { ok: false, message: r.errors.join(" ") };
    return { ok: true, message: `${t("testeEnviado", { to: r.to })}${r.charged ? ` ${t("creditsUsed", { n: r.charged })}` : ""}` };
  } catch (e) {
    return await failed(e);
  }
}

export async function markReadAction(_: SettingsResult, _f: FormData): Promise<SettingsResult> {
  try {
    await requirePermission("gerirConta");
    const { accountId } = await writerAccount();
    await markRead(accountId);
    revalidatePath(ALERTS_ROUTE);
    return { ok: true, message: (await texts())("pronto") };
  } catch (e) {
    return await failed(e);
  }
}
