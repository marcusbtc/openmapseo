import "server-only";

import { activeProvider } from "@/platform/config";
import { bugReportChatFromEnv, type TelegramChat } from "@/platform/telegram";

import { readAdminEmails } from "../bug-report/bug";

export type BugDelivery = { state: "pronta"; to: string[]; chat: TelegramChat | null } | { state: "semEmail" | "semDestino" };

function bugReportEmails(): string[] {
  const chosen = readAdminEmails(process.env.BUG_REPORTS_EMAIL);
  return chosen.length > 0 ? chosen : readAdminEmails(process.env.OPENMAPSEO_ADMINS);
}

export async function bugDelivery(): Promise<BugDelivery> {
  const emails = bugReportEmails();
  const chat = bugReportChatFromEnv();
  const provider = emails.length > 0 ? await activeProvider("email").catch(() => null) : null;
  const to = provider?.values.apiKey ? emails : [];
  if (to.length > 0 || chat) return { state: "pronta", to, chat };
  return { state: emails.length > 0 ? "semEmail" : "semDestino" };
}
