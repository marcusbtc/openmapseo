"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { deleteAccountAfterPlans } from "@/features/account/delete-account";
import { readRole, can } from "@/platform/auth/roles";
import { endSession, signedInUser } from "@/platform/auth/session";
import { prisma } from "@/platform/db/prisma";
import type { Translate } from "@/platform/i18n/translator";
import { serverTranslation } from "@/platform/i18n/server";

export type AccountResult = { ok: boolean; message: string; field?: string };

const texts = () => serverTranslation("servidor.conta");

async function currentUser(t: Translate) {
  const user = await signedInUser();
  if (!user) return { error: t("entreDeNovo") };
  return { id: user.id, email: user.email };
}

const profileSchema = (t: Translate) => z.object({
  nome: z.string().trim().min(2, t("informeNome")).max(80, t("nomeLongo")),
});

export async function saveProfile(form: FormData): Promise<AccountResult> {
  const t = await texts();
  const u = await currentUser(t);
  if ("error" in u) return { ok: false, message: u.error! };
  const d = profileSchema(t).safeParse({ nome: form.get("nome") ?? "" });
  if (!d.success) {
    const i = d.error.issues[0];
    return { ok: false, message: i?.message ?? t("confiraCampos"), field: String(i?.path[0] ?? "") };
  }
  await prisma.user.update({ where: { id: u.id }, data: { name: d.data.nome, lastName: null } });
  revalidatePath("/app", "layout");
  return { ok: true, message: t("dadosSalvos") };
}

export async function savePreferences(form: FormData): Promise<AccountResult> {
  const t = await texts();
  const u = await currentUser(t);
  if ("error" in u) return { ok: false, message: u.error! };
  const emailNotifications = form.get("notificacoesEmail") === "on";
  await prisma.user.update({ where: { id: u.id }, data: { emailNotifications } });
  revalidatePath("/app", "layout");
  return { ok: true, message: t("preferenciasSalvas") };
}

const EXCLUDED_WORDS = ["EXCLUIR", "DELETE", "ELIMINAR"];

export async function deleteAccount(form: FormData): Promise<AccountResult> {
  const t = await texts();
  const u = await currentUser(t);
  if ("error" in u) return { ok: false, message: u.error! };
  const user = await prisma.user.findUnique({ where: { id: u.id }, select: { accountId: true, role: true } });
  if (!user) return { ok: false, message: t("usuarioNaoEncontrado") };
  if (!can(readRole(user.role), "gerirEquipe")) return { ok: false, message: t("soDonoExclui") };
  if (!EXCLUDED_WORDS.includes(String(form.get("confirm") ?? "").trim().toUpperCase())) {
    return { ok: false, message: t("digiteConfirmacao"), field: "confirm" };
  }
  const outcome = await deleteAccountAfterPlans(user.accountId, endSession);
  if (outcome === "plan_not_canceled") return { ok: false, message: t("planoNaoCancelado") };
  redirect("/");
}
