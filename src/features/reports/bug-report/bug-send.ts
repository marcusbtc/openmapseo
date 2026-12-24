import "server-only";

import { createTranslator } from "next-intl";

import { mainBusinessId } from "@/features/businesses/main-id";
import { canViewProfile } from "@/features/team/scope";
import { sendEmail } from "@/platform/email";
import { limitExceeded } from "@/platform/rate-limit";
import { sendTelegramMessage, sendTelegramPhoto, type TelegramChat } from "@/platform/telegram";

import en from "../../../../messages/en.json";
import pacote from "../../../../package.json";

import { bugReportTelegramTexts, buildBugReportEmail, type BugReport } from "./bug";
import { MAX_BUG_REPORTS_PER_HOUR } from "./bug-options";
import { bugDelivery } from "../monthly/delivery";
import { businessSummary } from "../profile";

const HOUR = 60 * 60 * 1000;

export type BugSender = { id: string; email: string; nome: string | null; accountId: string };
export type BugSendResult = { ok: true } | { ok: false; codigo: "limite" | "semEmail" | "semDestino" | "falhou" };

export async function reportedBusiness(accountId: string): Promise<string | null> {
  const businessId = await mainBusinessId(accountId);
  if (!businessId || !(await canViewProfile(businessId))) return null;
  return (await businessSummary(accountId, businessId))?.name ?? null;
}

export async function sendBugReportToTelegram(chat: TelegramChat, texts: string[], screenshot: Buffer | null, delivery: typeof fetch = fetch): Promise<void> {
  for (const text of texts) await sendTelegramMessage(chat, text, delivery);
  if (!screenshot) return;
  try {
    await sendTelegramPhoto(chat, screenshot, delivery);
  } catch (error) {
    console.error("[bug-report] the text arrived without its screenshot", error);
  }
}

export async function deliverBugReport(sender: BugSender, bugReport: BugReport, browser: string | null, screenshot: Buffer | null = null): Promise<BugSendResult> {
  const delivery = await bugDelivery();
  if (delivery.estado !== "pronta") return { ok: false, codigo: delivery.estado };
  if (limitExceeded("relato-bug", sender.id, MAX_BUG_REPORTS_PER_HOUR, HOUR)) return { ok: false, codigo: "limite" };
  const t = createTranslator({ locale: "en", messages: en, namespace: "app.reportBug" });
  const context = {
    email: sender.email,
    nome: sender.nome || null,
    business: await reportedBusiness(sender.accountId),
    versao: pacote.version,
    browser,
    onde: t(`where.${bugReport.onde}`),
    frequencia: t(`often.${bugReport.frequencia}`),
  };
  const { subject, html } = buildBugReportEmail(bugReport, context);
  const emailOptions = {
    requireProvider: true,
    replyTo: sender.email || undefined,
    attachments: screenshot ? [{ filename: "screenshot.jpg", content: screenshot.toString("base64") }] : undefined,
  };
  const deliveries = await Promise.allSettled([
    ...delivery.para.map((para) => sendEmail(para, subject, html, emailOptions)),
    ...(delivery.chat ? [sendBugReportToTelegram(delivery.chat, bugReportTelegramTexts(bugReport, context), screenshot)] : []),
  ]);
  for (const failed of deliveries) if (failed.status === "rejected") console.error("[bug-report]", failed.reason);
  return deliveries.some((sent) => sent.status === "fulfilled") ? { ok: true } : { ok: false, codigo: "falhou" };
}
