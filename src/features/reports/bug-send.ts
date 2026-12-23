import "server-only";

import { createTranslator } from "next-intl";

import { mainBusinessId } from "@/features/businesses/main-id";
import { EmailUnavailable, sendEmail } from "@/platform/email";
import { limitExceeded } from "@/platform/rate-limit";

import en from "../../../messages/en.json";
import pacote from "../../../package.json";

import { buildBugReportEmail, type BugReport } from "./bug";
import { MAX_BUG_REPORTS_PER_HOUR } from "./bug-options";
import { bugDelivery } from "./delivery";
import { businessSummary } from "./profile";

const HOUR = 60 * 60 * 1000;

export type BugSender = { id: string; email: string; nome: string | null; accountId: string };
export type BugSendResult = { ok: true } | { ok: false; codigo: "limite" | "semEmail" | "semDestino" | "falhou" };

export async function deliverBugReport(sender: BugSender, bugReport: BugReport, browser: string | null): Promise<BugSendResult> {
  const delivery = await bugDelivery();
  if (delivery.estado !== "pronta") return { ok: false, codigo: delivery.estado };
  if (limitExceeded("relato-bug", sender.id, MAX_BUG_REPORTS_PER_HOUR, HOUR)) return { ok: false, codigo: "limite" };
  const t = createTranslator({ locale: "en", messages: en, namespace: "app.reportBug" });
  const profile = await businessSummary(sender.accountId, await mainBusinessId(sender.accountId));
  const { subject, html } = buildBugReportEmail(bugReport, {
    email: sender.email,
    nome: sender.nome || null,
    business: profile?.name ?? null,
    versao: pacote.version,
    browser,
    onde: t(`where.${bugReport.onde}`),
    frequencia: t(`often.${bugReport.frequencia}`),
  });
  const deliveries = await Promise.allSettled(delivery.para.map((para) => sendEmail(para, subject, html, { requireProvider: true })));
  if (deliveries.some((e) => e.status === "fulfilled")) return { ok: true };
  const reason = deliveries.find((e): e is PromiseRejectedResult => e.status === "rejected")?.reason;
  if (reason instanceof EmailUnavailable) return { ok: false, codigo: "semEmail" };
  console.error("[bug-report]", reason);
  return { ok: false, codigo: "falhou" };
}
