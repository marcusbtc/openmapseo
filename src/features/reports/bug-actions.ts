"use server";

import { headers } from "next/headers";

import { readBugReport } from "@/features/reports/bug";
import { deliverBugReport } from "@/features/reports/bug-send";
import { sessionUser } from "@/platform/auth/session";

export type BugResult =
  | { ok: true }
  | { ok: false; codigo: "sessao" | "curto" | "longo" | "invalido" | "limite" | "semEmail" | "semDestino" | "falhou" };

export async function sendBugReport(_: BugResult | null, f: FormData): Promise<BugResult> {
  const user = await sessionUser();
  if (!user) return { ok: false, codigo: "sessao" };

  const read = readBugReport(f);
  if (!read.ok) return { ok: false, codigo: read.erro };

  const cabecalhos = await headers();
  return deliverBugReport({ id: user.id, email: user.email, nome: user.nome || null, accountId: user.accountId }, read.bugReport, cabecalhos.get("user-agent"));
}
