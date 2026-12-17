"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { writerAccount } from "@/platform/auth/app-session";
import { userIsAdmin } from "@/features/admin/admin-access";
import { saveSystem } from "@/features/admin/system";
import { saveGeneralConfig } from "@/platform/config";
import { db } from "@/platform/db/db";
import { requirePermission } from "@/features/team/scope";
import { removeMember } from "@/features/team/team";
import { requireUser } from "@/platform/auth/session";
import type { Translate } from "@/platform/i18n/translator";
import { serverTranslation } from "@/platform/i18n/server";

export type SettingsResult = { ok: boolean; message: string } | null;

const texts = () => serverTranslation("servidor.conta");

const validationError = (e: z.ZodError, t: Translate): SettingsResult => ({ ok: false, message: e.issues[0]?.message ?? t("confiraCampos") });

export async function saveProfileAction(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const user = await requireUser();
  const t = await texts();
  const parsed = z.object({ name: z.string().trim().min(2, t("informeNome")).max(80) }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return validationError(parsed.error, t);
  await db.user.update({ where: { id: user.id }, data: { name: parsed.data.name } });
  revalidatePath("/app", "layout");
  return { ok: true, message: t("salvo") };
}

export async function saveSystemAction(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { accountId } = await writerAccount();
  const result = await saveSystem(Object.fromEntries(form), {
    isAdmin: userIsAdmin,
    renameAccount: async (name) => {
      await db.account.update({ where: { id: accountId }, data: { name } });
    },
    saveGeneralConfig,
  }, await texts());
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}

export async function addPersonAction(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { accountId } = await writerAccount();
  await requirePermission("gerirEquipe");
  const t = await texts();
  const parsed = z
    .object({
      name: z.string().trim().min(2, t("digaNome")).max(80),
      email: z.string().trim().toLowerCase().email(t("emailInvalido")),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return validationError(parsed.error, t);
  const { name, email } = parsed.data;
  if (await db.user.findUnique({ where: { email } })) return { ok: false, message: t("emailJaEntra") };
  await db.user.create({ data: { accountId, name, email, role: "gerente", emailConfirmed: false } });
  revalidatePath("/app/settings");
  return { ok: true, message: t("pessoaEntra", { name }) };
}

export async function removePersonAction(id: string): Promise<void> {
  const user = await requireUser();
  if (id === user.id) return;
  await requirePermission("gerirEquipe");
  if ((await removeMember(user.accountId, user.id, id)).ok) revalidatePath("/app/settings");
}
