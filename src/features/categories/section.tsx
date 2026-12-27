import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import type { CategoriesResult } from "@/features/engines/analyses";
import { CACHE_TTL_DAYS } from "@/features/engines/flow";
import { panelTexts } from "@/features/engines/panel-texts";
import { engineCost, targetKey, targetMatches } from "@/features/engines/prices";
import { latestForTarget } from "@/features/engines/store";
import { readBalance } from "@/features/gbp/balance";
import { readTarget, targetParams } from "@/features/extension/target";
import { DEFAULT_LEVEL, gridCost } from "@/features/grid/model";
import type { GridReadingView } from "@/features/grid/store";
import { readOwnCategories } from "@/features/profile-edit/service";
import { dateFormatter } from "@/platform/i18n/dates";

import { CategoriesCard, type KeywordReading, type Others } from "./categories-card";
import { analysisRows, compareCategories, storedCategories, type OwnCategories, type SavedCategories } from "./compare";
import { latestGridByKeyword } from "./readings";

const DAY = 24 * 60 * 60 * 1000;
const FIRST_GRID_SIZE = 3;

async function othersOf(accountId: string, reading: GridReadingView, own: OwnCategories, canEdit: boolean, balance: number): Promise<Others | null> {
  const center = reading.gridCenter ?? reading.center;
  const target = readTarget({ mode: "keyword", q: reading.keyword, lat: center.latitude.toFixed(7), lng: center.longitude.toFixed(7) });
  if (!targetMatches("categorias-palavra", target)) return null;
  const entry = await latestForTarget(accountId, "categorias-palavra", targetKey("categorias-palavra", target), new Date(Date.now() - CACHE_TTL_DAYS * DAY));
  if (entry?.status === "pronta") {
    const result = entry.result as CategoriesResult;
    return { kind: "ready", total: result.total, rows: analysisRows(result, own), savedAt: entry.createdAt.toISOString(), until: new Date(entry.createdAt.getTime() + CACHE_TTL_DAYS * DAY).toISOString() };
  }
  if (!canEdit) return null;
  const t = await getTranslations("app.profileCategories");
  const cost = engineCost("categorias-palavra", target);
  const texts = { ...(await panelTexts(cost, balance)), run: t("othersRun", { n: cost }) };
  return { kind: "offer", params: targetParams(target), cost, balance, running: entry?.status === "rodando" ? entry.id : null, texts };
}

export async function CategoriesSection({ accountId, profileId, businessName, saved, canEdit }: { accountId: string; profileId: string; businessName: string; saved: SavedCategories; canEdit: boolean }) {
  const locale = await getLocale();
  const [google, readings, balance] = await Promise.all([readOwnCategories(accountId, profileId, locale), latestGridByKeyword(accountId, profileId), readBalance(accountId)]);
  const managed = google.ok || google.code !== "no_profile";
  const connected = managed && (google.ok || google.code !== "no_google");
  const own = google.ok ? google.own : storedCategories(saved, managed);
  const day = dateFormatter(locale, { day: "numeric", month: "short" });
  const keywords: KeywordReading[] = await Promise.all(
    readings.map(async (reading) => ({
      id: reading.id,
      keyword: reading.keyword,
      date: day.format(reading.readAt),
      comparison: compareCategories(reading, own),
      others: await othersOf(accountId, reading, own, canEdit, balance),
    })),
  );
  return (
    <CategoriesCard
      key={profileId}
      profileId={profileId}
      businessName={businessName}
      own={own.list.map(({ label, role }) => ({ label, role }))}
      complete={own.complete}
      stale={managed && !google.ok}
      canEdit={canEdit && connected}
      canRun={canEdit}
      keywords={keywords}
      firstGrid={{ size: FIRST_GRID_SIZE, cost: gridCost(DEFAULT_LEVEL, FIRST_GRID_SIZE * FIRST_GRID_SIZE) }}
    />
  );
}
