"use server";

import { revalidatePath } from "next/cache";

import { db } from "@/platform/db/db";
import { canViewProfile, hasPermission } from "@/features/team/scope";
import { buildRequestedReport, setReportPassword } from "@/features/reports/monthly/monthly-store";
import { saveHidesNext } from "@/features/reports/shared-report/client-view";
import { readPassword } from "@/features/reports/shared-report/lock";
import { isLanguage } from "@/features/reports/monthly/report-period";
import { buildAllReports, saveReportSchedule, sendReportNow } from "@/features/reports/monthly/schedule-store";
import { sessionUser } from "@/platform/auth/session";

export type ReportResult =
  | { ok: true; action: "salvo" | "montado" | "builtAll" | "enviado" | "passwordSet" | "passwordCleared" | "viewSaved"; n?: number }
  | { ok: false; codigo: "sessao" | "perfil" | "vazio" | "invalido" | "muitos" | "dia" | "idioma" | "semAgenda" | "semRelatorio" | "semEmail" | "falhou" | "limite" | "password" };

type Session = { error: "sessao" | "perfil" } | { user: { id: string }; accountId: string; profileId: string };

async function sessionProfile(f: FormData): Promise<Session> {
  const user = await sessionUser();
  if (!user?.accountId) return { error: "sessao" };
  const profileId = String(f.get("perfilId") ?? "");
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId: user.accountId, active: true }, select: { id: true } });
  if (!profile) return { error: "perfil" };
  if (!(await hasPermission("escrever")) || !(await canViewProfile(profile.id))) return { error: "perfil" };
  return { user, accountId: user.accountId, profileId: profile.id };
}

export async function saveSchedule(_: ReportResult | null, f: FormData): Promise<ReportResult> {
  const s = await sessionProfile(f);
  if ("error" in s) return { ok: false, codigo: s.error };
  const saved = await saveReportSchedule(s.accountId, s.profileId, { active: f.get("ativo") === "on", emails: f.get("emails"), day: f.get("dia"), language: f.get("idioma") });
  if (!saved.ok) return saved;
  revalidatePath("/app/reports");
  return { ok: true, action: "salvo" };
}

export async function buildNow(_: ReportResult | null, f: FormData): Promise<ReportResult> {
  const s = await sessionProfile(f);
  if ("error" in s) return { ok: false, codigo: s.error };
  const rel = await buildRequestedReport({ accountId: s.accountId, perfilId: s.profileId, quando: f.get("quando"), idioma: f.get("idioma") });
  if (!rel) return { ok: false, codigo: "perfil" };
  revalidatePath("/app/reports");
  return { ok: true, action: "montado" };
}

export async function buildAllNow(_: ReportResult | null, f: FormData): Promise<ReportResult> {
  const user = await sessionUser();
  if (!user?.accountId) return { ok: false, codigo: "sessao" };
  if (!(await hasPermission("escrever"))) return { ok: false, codigo: "perfil" };
  const built = await buildAllReports(user.accountId, f.get("idioma"), { onlyMissing: f.get("only") === "missing" });
  if (built.length === 0) return { ok: false, codigo: "perfil" };
  revalidatePath("/app/reports");
  return { ok: true, action: "builtAll", n: built.length };
}

export async function sendNow(_: ReportResult | null, f: FormData): Promise<ReportResult> {
  const s = await sessionProfile(f);
  if ("error" in s) return { ok: false, codigo: s.error };
  const r = await sendReportNow(s.accountId, s.profileId, String(f.get("relatorioId") ?? ""), s.user.id);
  if (r.ok || r.codigo === "semEmail" || r.codigo === "falhou") revalidatePath("/app/reports");
  return r.ok ? { ok: true, action: "enviado", n: r.sent.length } : r;
}

export async function saveReportPassword(_: ReportResult | null, f: FormData): Promise<ReportResult> {
  const s = await sessionProfile(f);
  if ("error" in s) return { ok: false, codigo: s.error };
  const password = readPassword(f.get("password"));
  if (!password) return { ok: false, codigo: "password" };
  const saved = await setReportPassword(s.accountId, String(f.get("relatorioId") ?? ""), password, s.profileId);
  if (!saved) return { ok: false, codigo: "semRelatorio" };
  revalidatePath("/app/reports");
  return { ok: true, action: "passwordSet" };
}

export async function clearReportPassword(_: ReportResult | null, f: FormData): Promise<ReportResult> {
  const s = await sessionProfile(f);
  if ("error" in s) return { ok: false, codigo: s.error };
  const saved = await setReportPassword(s.accountId, String(f.get("relatorioId") ?? ""), null, s.profileId);
  if (!saved) return { ok: false, codigo: "semRelatorio" };
  revalidatePath("/app/reports");
  return { ok: true, action: "passwordCleared" };
}

export async function saveClientView(_: ReportResult | null, f: FormData): Promise<ReportResult> {
  const s = await sessionProfile(f);
  if ("error" in s) return { ok: false, codigo: s.error };
  const language = f.get("idioma");
  if (!isLanguage(language)) return { ok: false, codigo: "idioma" };
  await saveHidesNext({ accountId: s.accountId, profileId: s.profileId }, f.get("view") === "client", language);
  revalidatePath("/app/reports");
  return { ok: true, action: "viewSaved" };
}
