import "server-only";

import { otherBusinessesOf } from "@/features/insights/stored-state";
import { db } from "@/platform/db/db";

import type { ReportData } from "../report-data";
import { nextSend } from "../monthly/schedule-inputs";

type ReportOwner = { accountId: string; profileId: string };

export async function hidesNext({ accountId, profileId }: ReportOwner): Promise<boolean> {
  const schedule = await db.reportSchedule.findUnique({ where: { accountId_profileId: { accountId, profileId } }, select: { hideNext: true } });
  return schedule?.hideNext ?? false;
}

export async function saveHidesNext({ accountId, profileId }: ReportOwner, hideNext: boolean, language: string): Promise<void> {
  await db.reportSchedule.upsert({
    where: { accountId_profileId: { accountId, profileId } },
    create: { accountId, profileId, hideNext, language, emails: "", active: false, nextAt: nextSend(1, new Date()) },
    update: { hideNext },
  });
}

export async function withoutOtherBusinesses({ accountId, profileId }: ReportOwner, data: ReportData): Promise<ReportData> {
  if (!data.insights?.terms.length) return data;
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { id: true, name: true, googleLocation: true } });
  if (!profile) return data;
  const namesOther = await otherBusinessesOf(accountId, profile);
  return { ...data, insights: { ...data.insights, terms: data.insights.terms.filter((term) => !namesOther(term)) } };
}
