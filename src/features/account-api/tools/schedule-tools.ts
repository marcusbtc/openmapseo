import "server-only";

import { z } from "zod";

import { checkAlertsNow, testAlertsNow } from "@/features/alerts/run-now";
import { REPORT_LANGUAGES } from "@/features/reports/monthly/report-period";
import { listAccountReports } from "@/features/reports/monthly/monthly-store";
import { buildAllReports, readReportSchedule, saveReportSchedule, sendReportNow, type SavedSchedule } from "@/features/reports/monthly/schedule-store";
import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { requireKeyOwner, requireKeyWriter } from "@/features/account-api/owner";
import { report, reportView } from "./report-tools";
import { accountProfile, fail, idempotencyKey, isoDate, profileId, profileRef } from "@/features/account-api/shared";

const scheduleOutput = z
  .object({
    active: z.boolean(),
    emails: z.array(z.string()).describe("Addresses the report goes to each month."),
    day: z.number().describe("Day of the month the report is emailed, 1 to 28."),
    language: z.enum(REPORT_LANGUAGES),
    nextAt: isoDate.describe("When the next email goes out, if active."),
    hideNextSteps: z.boolean(),
  })
  .nullable()
  .describe("null when the profile has no schedule yet.");

function scheduleView(schedule: SavedSchedule | null) {
  return schedule ? { active: schedule.active, emails: schedule.emails, day: schedule.day, language: schedule.language, nextAt: schedule.nextAt.toISOString(), hideNextSteps: schedule.hideNext } : null;
}

const getReportSchedule = defineAction({
  name: "get_report_schedule",
  description: "The monthly report schedule of a profile: on or off, the day of the month, the recipients and the language.",
  scope: "read",
  method: "GET",
  path: "/reports/schedule",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: profileRef, schedule: scheduleOutput }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    return { profile: { id: profile.id, name: profile.name }, schedule: scheduleView(await readReportSchedule(accountId, profile.id)) };
  },
});

const saveReportScheduleAction = defineAction({
  name: "save_report_schedule",
  description: "Turn the monthly report email of a profile on or off and set its day, recipients and language. Free. The report is built and emailed on that day each month while active.",
  scope: "write",
  method: "POST",
  path: "/reports/schedule",
  input: z.object({
    profile_id: profileId,
    active: z.boolean(),
    emails: z.array(z.string().max(200)).max(20).default([]).describe("Recipients. At least one when active is true."),
    day: z.number().int().min(1).max(28).default(1).describe("Day of the month, 1 to 28."),
    language: z.enum(REPORT_LANGUAGES).default("en"),
    hide_next_steps: z.boolean().optional().describe("Leave what to fix next out of the reports. Omit to keep."),
  }),
  output: z.object({ profile: profileRef, schedule: scheduleOutput }),
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    const saved = await saveReportSchedule(context.accountId, profile.id, { active: args.active === true, emails: (args.emails as string[]).join(","), day: String(args.day), language: args.language, ...(typeof args.hide_next_steps === "boolean" ? { hideNext: args.hide_next_steps } : {}) });
    if (!saved.ok) return fail(`agenda_${saved.codigo}`);
    return { profile: { id: profile.id, name: profile.name }, schedule: scheduleView(saved.schedule) };
  },
});

const sendReport = defineAction({
  name: "send_report",
  description: "Email one report now to the recipients of its profile's report schedule. Free. Up to 30 report emails per hour.",
  scope: "write",
  method: "POST",
  path: "/reports/{id}/send",
  input: z.object({ id: z.string().min(1).max(64).describe("Report id from list_reports.") }),
  output: z.object({ id: z.string(), sentTo: z.array(z.string()) }),
  async run(context, args) {
    const found = await db.clientReport.findFirst({ where: { id: String(args.id), accountId: context.accountId }, select: { profileId: true } });
    if (!found) return fail("nao_achou");
    const owner = await requireKeyWriter(context, found.profileId);
    const sent = await sendReportNow(context.accountId, found.profileId, String(args.id), owner?.userId ?? context.key.id);
    if (!sent.ok) return fail(`envio_${sent.codigo}`);
    return { id: String(args.id), sentTo: sent.sent };
  },
});

const buildAllReportsAction = defineAction({
  name: "build_all_reports",
  description: "Build last month's client report for every profile of the account at once, from the data already stored. Free. Each profile uses the language of its report schedule, or language when it has none. Nothing is emailed.",
  scope: "write",
  method: "POST",
  path: "/reports/all",
  idempotency: "replay",
  input: z.object({ language: z.enum(REPORT_LANGUAGES).default("en").describe("Language for profiles without a report schedule."), idempotency_key: idempotencyKey }),
  output: z.object({ built: z.number(), reports: z.array(report) }),
  async run(context, args) {
    await requireKeyWriter(context);
    const ids = await buildAllReports(context.accountId, args.language);
    if (ids.length === 0) return fail("sem_perfil");
    const [reports, base] = await Promise.all([listAccountReports(context.accountId), publicUrl()]);
    return { built: ids.length, reports: reports.filter((item) => ids.includes(item.id)).map((item) => reportView(item, base)) };
  },
});

const checkAlerts = defineAction({
  name: "check_alerts",
  description: "Read the Google businesses of the account now and raise alerts for what changed since the last check. Free; emails cost alertEmail credits per address. Owner or manager key only. Once every two minutes.",
  scope: "write",
  method: "POST",
  path: "/alerts/check",
  input: z.object({}),
  output: z.object({
    profiles: z.number().describe("Profiles linked to Google."),
    attempted: z.number(),
    checked: z.number(),
    newAlerts: z.number(),
    sentBy: z.array(z.string()).describe("Channels the new alerts went out on."),
    errors: z.array(z.string()),
  }),
  async run(context) {
    await requireKeyOwner(context, "gerirConta");
    const done = await checkAlertsNow(context.accountId);
    if (!done.ok) return fail(done.codigo);
    const w = done.watch;
    return { profiles: w.perfis, attempted: w.tentados, checked: w.lidos, newAlerts: w.novos, sentBy: w.sent, errors: w.errors };
  },
});

const sendTestAlert = defineAction({
  name: "send_test_alert",
  description: "Send a test alert to the first alert address, for alertEmail credits. Owner or manager key only. Once every two minutes.",
  scope: "write",
  method: "POST",
  path: "/alerts/test",
  input: z.object({}),
  output: z.object({ sentBy: z.array(z.string()).describe("Channels the test went out on. Empty when no channel is on."), errors: z.array(z.string()) }),
  async run(context) {
    await requireKeyOwner(context, "gerirConta");
    const done = await testAlertsNow(context.accountId);
    if (!done.ok) return fail(done.codigo);
    return { sentBy: done.sent.channels, errors: done.sent.errors };
  },
});

export const SCHEDULE_ACTIONS: AccountAction[] = [getReportSchedule, saveReportScheduleAction, sendReport, buildAllReportsAction, checkAlerts, sendTestAlert];
