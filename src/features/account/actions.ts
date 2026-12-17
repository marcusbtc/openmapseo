"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { removeAccountData as apagarConta } from "@/features/account/delete-account";
import { readRole, can } from "@/features/team/roles";
import { endSession, signedInUser } from "@/platform/auth/session";
import { prisma } from "@/platform/db/prisma";
import type { Translate } from "@/platform/i18n/translator";
import { serverTranslation } from "@/platform/i18n/server";

export type AccountResult = { ok: boolean; mensagem: string; campo?: string };

const texts = () => serverTranslation("servidor.conta");

async function currentUser(t: Translate) {
  const user = await signedInUser();
  if (!user) return { erro: t("entreDeNovo") };
  return { id: user.id, email: user.email };
}

const profileSchema = (t: Translate) => z.object({
  nome: z.string().trim().min(2, t("informeNome")).max(80, t("nomeLongo")),
  telefone: z
    .string()
    .trim()
    .max(20)
    .transform((v) => v.replace(/[^\d+()\s-]/g, ""))
    .refine((v) => !v || v.replace(/\D/g, "").length >= 10, t("whatsappFormato")),
});

export async function saveProfile(form: FormData): Promise<AccountResult> {
  const t = await texts();
  const u = await currentUser(t);
  if ("erro" in u) return { ok: false, mensagem: u.erro! };
  const d = profileSchema(t).safeParse({ nome: form.get("nome") ?? "", telefone: form.get("telefone") ?? "" });
  if (!d.success) {
    const i = d.error.issues[0];
    return { ok: false, mensagem: i?.message ?? t("confiraCampos"), campo: String(i?.path[0] ?? "") };
  }
  await prisma.user.update({ where: { id: u.id }, data: { name: d.data.nome, phone: d.data.telefone || null } });
  revalidatePath("/app", "layout");
  return { ok: true, mensagem: t("dadosSalvos") };
}

export async function savePreferences(form: FormData): Promise<AccountResult> {
  const t = await texts();
  const u = await currentUser(t);
  if ("erro" in u) return { ok: false, mensagem: u.erro! };
  const emailNotifications = form.get("notificacoesEmail") === "on";
  await prisma.user.update({ where: { id: u.id }, data: { emailNotifications } });
  revalidatePath("/app", "layout");
  return { ok: true, mensagem: t("preferenciasSalvas") };
}

const EXCLUDED_WORDS = ["EXCLUIR", "DELETE", "ELIMINAR"];

export async function deleteAccount(form: FormData): Promise<AccountResult> {
  const t = await texts();
  const u = await currentUser(t);
  if ("erro" in u) return { ok: false, mensagem: u.erro! };
  const user = await prisma.user.findUnique({ where: { id: u.id }, select: { accountId: true, role: true } });
  if (!user) return { ok: false, mensagem: t("usuarioNaoEncontrado") };
  if (!can(readRole(user.role), "gerirEquipe")) return { ok: false, mensagem: t("soDonoExclui") };
  if (!EXCLUDED_WORDS.includes(String(form.get("confirm") ?? "").trim().toUpperCase())) {
    return { ok: false, mensagem: t("digiteConfirmacao"), campo: "confirm" };
  }
  await endSession();
  await apagarConta(user.accountId);
  redirect("/");
}
