import "server-only";

import { db } from "@/platform/db/db";
import { limitExceeded } from "@/platform/rate-limit";

import { isLanguage, previousPeriod, type ReportLanguage } from "./report-period";
import { nextSend, readDay, readEmails } from "./schedule-inputs";
import { buildRequestedReport, sendReport } from "./monthly-store";
import { accountProfiles } from "../profile";

const HOUR = 60 * 60 * 1000;
const MAX_SENDS_PER_HOUR = 30;

export type ScheduleInput = { active: boolean; emails: unknown; day: unknown; language: unknown; hideNext?: boolean };
export type ScheduleError = "vazio" | "invalido" | "muitos" | "dia" | "idioma";
export type SavedSchedule = { active: boolean; emails: string[]; day: number; language: ReportLanguage; nextAt: Date; hideNext: boolean };

export async function saveReportSchedule(accountId: string, profileId: string, input: ScheduleInput): Promise<{ ok: true; schedule: SavedSchedule } | { ok: false; codigo: ScheduleError }> {
  const emails = readEmails(input.emails);
  if (!emails.ok && (input.active || emails.erro !== "vazio")) return { ok: false, codigo: emails.erro };
  const day = readDay(input.day);
  if (day === null) return { ok: false, codigo: "dia" };
  if (!isLanguage(input.language)) return { ok: false, codigo: "idioma" };
  const data = { emails: emails.ok ? emails.emails.join(",") : "", day, language: input.language, active: input.active, nextAt: nextSend(day, new Date()), ...(input.hideNext === undefined ? {} : { hideNext: input.hideNext }) };
  const row = await db.reportSchedule.upsert({
    where: { accountId_profileId: { accountId, profileId } },
    create: { accountId, profileId, ...data },
    update: data,
  });
  return { ok: true, schedule: { active: data.active, emails: emails.ok ? emails.emails : [], day, language: input.language, nextAt: data.nextAt, hideNext: row.hideNext } };
}

export async function readReportSchedule(accountId: string, profileId: string): Promise<SavedSchedule | null> {
  const row = await db.reportSchedule.findUnique({ where: { accountId_profileId: { accountId, profileId } } });
  if (!row) return null;
  return { active: row.active, emails: row.emails.split(",").filter(Boolean), day: row.day, language: isLanguage(row.language) ? row.language : "en", nextAt: row.nextAt, hideNext: row.hideNext };
}

export async function withoutLastReport<P extends { id: string }>(accountId: string, profiles: readonly P[], now = new Date()): Promise<P[]> {
  const saved = await db.clientReport.findMany({ where: { accountId, period: previousPeriod(now) }, select: { profileId: true } });
  const covered = new Set(saved.map((report) => report.profileId));
  return profiles.filter((profile) => !covered.has(profile.id));
}

export async function buildAllReports(accountId: string, fallbackLanguage: unknown, { onlyMissing }: { onlyMissing: boolean } = { onlyMissing: false }): Promise<string[]> {
  const everyone = await accountProfiles(accountId);
  const profiles = onlyMissing ? await withoutLastReport(accountId, everyone) : everyone;
  const schedules = await db.reportSchedule.findMany({ where: { accountId, profileId: { in: profiles.map((p) => p.id) } }, select: { profileId: true, language: true } });
  const built: string[] = [];
  for (const profile of profiles) {
    const scheduled = schedules.find((s) => s.profileId === profile.id)?.language;
    const report = await buildRequestedReport({ accountId, perfilId: profile.id, quando: "anterior", idioma: isLanguage(scheduled) ? scheduled : fallbackLanguage });
    if (report) built.push(report.id);
  }
  return built;
}

export type SendNowResult = { ok: true; sent: string[] } | { ok: false; codigo: "semAgenda" | "semRelatorio" | "limite" | "semEmail" | "falhou" };

export async function sendReportNow(accountId: string, profileId: string, reportId: string, senderId: string): Promise<SendNowResult> {
  const [schedule, report] = await Promise.all([
    db.reportSchedule.findUnique({ where: { accountId_profileId: { accountId, profileId } } }),
    db.clientReport.findFirst({ where: { id: reportId, accountId, profileId } }),
  ]);
  const emails = schedule?.emails.split(",").filter(Boolean) ?? [];
  if (emails.length === 0) return { ok: false, codigo: "semAgenda" };
  if (!report) return { ok: false, codigo: "semRelatorio" };
  if (limitExceeded("relatorio-cliente", senderId, MAX_SENDS_PER_HOUR, HOUR)) return { ok: false, codigo: "limite" };
  const r = await sendReport(report, emails);
  return r.ok ? { ok: true, sent: r.sent } : { ok: false, codigo: r.codigo === "semEmail" ? "semEmail" : "falhou" };
}
