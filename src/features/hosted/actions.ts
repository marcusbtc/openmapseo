"use server";

import { revalidatePath } from "next/cache";

import { userIsAdmin } from "@/features/admin/admin-access";
import type { SettingsResult } from "@/features/settings/actions";
import { requireUser } from "@/platform/auth/session";
import { HOSTED_SERVICES } from "@/platform/hosted/state";
import { serverTranslation } from "@/platform/i18n/server";

import { chooseServices, connectWithKey, disconnect } from "./connect";

async function mayChange(): Promise<boolean> {
  await requireUser();
  return userIsAdmin();
}

export async function connectHostedKeyAction(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const t = await serverTranslation("app.hosted.notice");
  if (!(await mayChange())) return { ok: false, message: t("adminOnly") };
  const connected = await connectWithKey(String(form.get("key") ?? ""));
  if (!connected.ok) return { ok: false, message: t(connected.failure) };
  revalidatePath("/app", "layout");
  return { ok: true, message: t("connected", { account: connected.account }) };
}

export async function chooseHostedServicesAction(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const t = await serverTranslation("app.hosted.notice");
  if (!(await mayChange())) return { ok: false, message: t("adminOnly") };
  const typed = form.getAll("service");
  await chooseServices(HOSTED_SERVICES.filter((service) => typed.includes(service)));
  revalidatePath("/app", "layout");
  return { ok: true, message: t("chosen") };
}

export async function disconnectHostedAction(): Promise<void> {
  if (!(await mayChange())) return;
  await disconnect();
  revalidatePath("/app", "layout");
}
