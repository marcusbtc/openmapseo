"use server";

import { headers } from "next/headers";

import { readBugReport } from "@/features/reports/bug-report/bug";
import { readScreenshot } from "@/features/reports/bug-report/bug-screenshot";
import { deliverBugReport } from "@/features/reports/bug-report/bug-send";
import { sessionUser } from "@/platform/auth/session";

export type BugResult =
  | { ok: true }
  | { ok: false; code: "sessao" | "curto" | "longo" | "invalido" | "limite" | "semEmail" | "semDestino" | "falhou" | "screenshotSize" | "screenshotFormat" };

export async function sendBugReport(_: BugResult | null, f: FormData): Promise<BugResult> {
  const user = await sessionUser();
  if (!user) return { ok: false, code: "sessao" };

  const read = readBugReport(f);
  if (!read.ok) return { ok: false, code: read.error };
  const screenshot = await readScreenshot(f.get("screenshot"));
  if (!screenshot.ok) return screenshot;

  const requestHeaders = await headers();
  return deliverBugReport({ id: user.id, email: user.email, name: user.name || null, accountId: user.accountId }, read.bugReport, requestHeaders.get("user-agent"), screenshot.image);
}
