"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";

import { writerAccount } from "@/platform/auth/app-session";
import { readCompetitorsState } from "@/features/competitors/store";

import { liveSentimentDeps } from "./live";
import { advanceSentiment, runOwnSentiment, startCompetitorSentiment, type SentimentView } from "./run";
import { COMPETITORS_PER_RUN } from "./themes";

const ROUTE = "/app/reviews/themes";

export type SentimentActionResult = { ok: true; message: string } | { ok: false; message: string };

async function accountId(): Promise<string | null> {
  try {
    return (await writerAccount()).accountId;
  } catch {
    return null;
  }
}

export async function runOwnThemesAction(profileId: string, confirmedCost: number): Promise<SentimentActionResult> {
  const t = await getTranslations("app.reviewThemes");
  const account = await accountId();
  if (!account) return { ok: false, message: t("err.noAccess") };
  const result = await runOwnSentiment(account, profileId, { confirmedCost, key: randomUUID() }, await liveSentimentDeps(account));
  revalidatePath(ROUTE);
  if (!result.ok) return { ok: false, message: t(`err.${result.code}`, { credits: result.credits }) };
  return { ok: true, message: t("doneOwn", { credits: result.charged }) };
}

export async function runCompetitorThemesAction(profileId: string, placeIds: string[], confirmedCost: number): Promise<SentimentActionResult> {
  const t = await getTranslations("app.reviewThemes");
  const account = await accountId();
  if (!account) return { ok: false, message: t("err.noAccess") };
  const state = await readCompetitorsState(account, profileId);
  const chosen = (state.ultima?.leitura.competitors ?? []).filter((competitor) => placeIds.includes(competitor.placeId)).slice(0, COMPETITORS_PER_RUN);
  if (!chosen.length) return { ok: false, message: t("err.pickCompetitor") };
  const deps = await liveSentimentDeps(account);
  const each = confirmedCost / chosen.length;
  let started = 0;
  let failure: string | null = null;
  for (const competitor of chosen) {
    const result = await startCompetitorSentiment(account, profileId, { placeId: competitor.placeId, name: competitor.name, latitude: competitor.latitude, longitude: competitor.longitude }, { confirmedCost: each, key: randomUUID() }, deps);
    if (result.ok) started += 1;
    else failure = t(`err.${result.code}`, { credits: result.credits * chosen.length });
    if (!result.ok && (result.code === "balance" || result.code === "confirm" || result.code === "off")) break;
  }
  revalidatePath(ROUTE);
  if (!started) return { ok: false, message: failure ?? t("err.failed", { credits: 0 }) };
  return { ok: true, message: t("startedCompetitors", { count: started }) };
}

export async function advanceThemesAction(ids: string[]): Promise<SentimentView[]> {
  const account = await accountId();
  if (!account) return [];
  const deps = await liveSentimentDeps(account);
  const views = await Promise.all(ids.slice(0, 10).map((id) => advanceSentiment(account, id, deps)));
  return views.filter((view): view is SentimentView => view !== null);
}
