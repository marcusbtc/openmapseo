"use server";

import { headers } from "next/headers";

import { readBugReport } from "@/features/reports/bug-report/bug";
import { readScreenshot } from "@/features/reports/bug-report/bug-screenshot";
import { deliverBugReport } from "@/features/reports/bug-report/bug-send";
import { sessionUser } from "@/platform/auth/session";

export type BugResult =
  | { ok: true }
  | { ok: false; codigo: "sessao" | "curto" | "longo" | "invalido" | "limite" | "semEmail" | "semDestino" | "falhou" | "screenshotSize" | "screenshotFormat" };

export async function sendBugReport(_: BugResult | null, f: FormData): Promise<BugResult> {
  const user = await sessionUser();
  if (!user) return { ok: false, codigo: "sessao" };

  const read = readBugReport(f);
  if (!read.ok) return { ok: false, codigo: read.erro };
  const screenshot = await readScreenshot(f.get("screenshot"));
  if (!screenshot.ok) return screenshot;

  const cabecalhos = await headers();
  return deliverBugReport({ id: user.id, email: user.email, nome: user.nome || null, accountId: user.accountId }, read.bugReport, cabecalhos.get("user-agent"), screenshot.image);
}
