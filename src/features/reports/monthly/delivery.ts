import "server-only";

import { activeProvider } from "@/platform/config";
import { bugReportChatFromEnv, type TelegramChat } from "@/platform/telegram";

import { emailsDeAdmin } from "../bug-report/bug";

export type BugDelivery = { estado: "pronta"; para: string[]; chat: TelegramChat | null } | { estado: "semEmail" | "semDestino" };

function bugReportEmails(): string[] {
  const chosen = emailsDeAdmin(process.env.BUG_REPORTS_EMAIL);
  return chosen.length > 0 ? chosen : emailsDeAdmin(process.env.OPENMAPSEO_ADMINS);
}

export async function bugDelivery(): Promise<BugDelivery> {
  const emails = bugReportEmails();
  const chat = bugReportChatFromEnv();
  const provider = emails.length > 0 ? await activeProvider("email").catch(() => null) : null;
  const para = provider?.values.apiKey ? emails : [];
  if (para.length > 0 || chat) return { estado: "pronta", para, chat };
  return { estado: emails.length > 0 ? "semEmail" : "semDestino" };
}
