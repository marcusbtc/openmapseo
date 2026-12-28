import "server-only";

import { getTranslations } from "next-intl/server";

import { publicUrl } from "@/platform/config";
import { db } from "@/platform/db/db";
import { dateFormatter } from "@/platform/i18n/dates";

import { clientBrand } from "../brand/brand";
import { readBrand, type ClientBrand } from "../brand/brand-base";
import { reportTranslator } from "../copy";
import { reportLinks } from "../monthly/monthly-store";
import { accountProfiles } from "../profile";
import { readData, type ReportData } from "../report-data";
import { byAttention, reportState, type ReportRow } from "./report-list-model";
import { isLanguage, monthName, monthWord, periodOf, previousPeriod, type ReportLanguage } from "../monthly/report-period";
import { missingParts, REPORT_PARTS, reportStory, type ReportStory } from "../shared-report/report-story";

const REPORTS_READ = 600;

export type ReportPreviewData = { client: string; month: string; brand: ClientBrand; story: ReportStory; page: string };
export type ReportList = { rows: ReportRow[]; month: string; monthFull: string; preview: ReportPreviewData | null };

type Built = { row: ReportRow; data: ReportData; story: ReportStory; brandJson: string };

function fullest(built: readonly Built[]): Built | null {
  const weight = ({ story }: Built) => (story.maps.length ? 10 : 0) + story.figures.length;
  return built.reduce<Built | null>((best, item) => (!best || weight(item) > weight(best) ? item : best), null);
}

export async function reportList(accountId: string, language: ReportLanguage, now = new Date()): Promise<ReportList> {
  const profiles = await accountProfiles(accountId);
  const ids = profiles.map((profile) => profile.id);
  const period = previousPeriod(now);
  const owned = { accountId, profileId: { in: ids } };
  const [t, base, schedules, saved, contents] = await Promise.all([
    getTranslations("app.clientReports"),
    publicUrl(),
    db.reportSchedule.findMany({ where: owned }),
    db.clientReport.findMany({
      where: owned,
      orderBy: [{ period: "desc" }, { updatedAt: "desc" }],
      select: { id: true, profileId: true, period: true, token: true, sentAt: true, opens: true, sendError: true, passwordHash: true },
      take: REPORTS_READ,
    }),
    db.clientReport.findMany({ where: { ...owned, period }, select: { id: true, dataJson: true, brandJson: true } }),
  ]);
  const day = (date: Date) => dateFormatter(language, { day: "numeric", month: "short" }).format(date);
  const copy = reportTranslator(language);
  const contentOf = new Map(contents.map((content) => [content.id, content]));
  const built: Built[] = [];

  const rows = profiles.map((profile): ReportRow => {
    const schedule = schedules.find((item) => item.profileId === profile.id) ?? null;
    const reports = saved.filter((item) => item.profileId === profile.id);
    const report = reports.find((item) => item.period === period) ?? null;
    const content = report ? contentOf.get(report.id) : undefined;
    const data = content ? readData(content.dataJson) : null;
    const story = data ? reportStory(data, copy, language) : null;
    const missing = data ? missingParts(data) : [];
    const state = reportState(report, missing.length < REPORT_PARTS.length);
    const notes = {
      opened: () => t("openedTimes", { n: report?.opens ?? 0 }),
      sent: () => t("sentShort", { date: report?.sentAt ? day(report.sentAt) : "" }),
      ready: () => t("state.ready"),
      empty: () => t("state.empty"),
      missing: () => t("state.missing"),
      failed: () => t("state.failed"),
    };
    const links = report ? reportLinks("", report.token) : null;
    const contacts = story?.figures.find((figure) => figure.id === "contacts");
    const place = story?.searches[0];
    const row: ReportRow = {
      id: profile.id,
      name: profile.name,
      city: profile.city?.trim() || null,
      language: schedule && isLanguage(schedule.language) ? schedule.language : language,
      state,
      stateNote: notes[state](),
      report: report && links ? { id: report.id, page: `${links.page}?v=app`, share: reportLinks(base, report.token).page, pdf: links.pdf, locked: report.passwordHash !== null, error: report.sendError } : null,
      schedule: schedule ? { emails: schedule.emails, day: schedule.day, active: schedule.active && Boolean(schedule.emails), next: schedule.active && schedule.emails ? day(schedule.nextAt) : null } : null,
      hideNext: schedule?.hideNext ?? false,
      contacts: contacts ? { value: contacts.value, change: contacts.change } : null,
      place: place ? { value: `${place.percent}%`, change: place.before === null ? null : place.change } : null,
      missing,
      months: reports
        .filter((item) => item.period !== period)
        .map((item) => {
          const other = reportLinks("", item.token);
          const label = monthName(item.period, language);
          return { id: item.id, label: item.period === periodOf(now) ? t("monthSoFar", { month: label }) : label, page: `${other.page}?v=app`, pdf: other.pdf };
        }),
    };
    if (content && data && story) built.push({ row, data, story, brandJson: content.brandJson });
    return row;
  });

  const shown = fullest(built);
  return {
    rows: byAttention(rows),
    month: monthWord(period, language),
    monthFull: monthName(period, language),
    preview: shown?.row.report
      ? { client: shown.data.client.name, month: monthName(period, language), brand: await clientBrand(accountId, readBrand(shown.brandJson, shown.data.client.name), shown.row.id), story: shown.story, page: shown.row.report.page }
      : null,
  };
}
