import "server-only";

import { getAppSession } from "@/platform/auth/app-session";
import { serverTranslation } from "@/platform/i18n/server";
import { auth } from "@/platform/auth/auth";
import { hasPermission } from "@/features/team/scope";

export type DeniedMessages = { notOwner: string; notManager: string };

export async function requireAccountOwner(denied: DeniedMessages): Promise<{ accountId: string } | { ok: false; message: string }> {
  const [appSession, session, t] = await Promise.all([getAppSession(), auth(), serverTranslation("servidor.acesso")]);
  if (!appSession.accountId) return { ok: false, message: t("semConta") };
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { ok: false, message: t(denied.notOwner) };
  if (!(await hasPermission("gerirConta"))) return { ok: false, message: t(denied.notManager) };
  return { accountId: appSession.accountId };
}

export async function accessText(key: string): Promise<string> {
  return (await serverTranslation("servidor.acesso"))(key);
}
