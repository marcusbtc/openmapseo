import { getLocale, getTranslations } from "next-intl/server";

import { isBillingOn } from "@/features/billing/mode";
import { DEFAULT_LEVEL, DEFAULT_SIZE, DEFAULT_SPACING, gridCost } from "@/features/grid/model";
import { spacingKm } from "@/features/grid/lattice";
import { formatDate } from "@/platform/i18n/dates";

import type { Dashboard, FirstReading as FirstReadingData } from "./dashboard-data";
import { keywordKey, mapChange, type KeywordMap, type Step } from "./dashboard-model";
import { FirstReading } from "./first-reading";
import { MapStage, type StageView } from "./map-stage";
import type { HomeProfile } from "./model";
import { NextSteps } from "./next-steps";
import { RankMap, type RankMapView } from "./rank-map";
import { relativeTime } from "./relative-time";
import { StatCards } from "./stat-cards";
import { stepsFrom, streetMap } from "./street-map";

type DashboardT = Awaited<ReturnType<typeof getTranslations<"app.dashboard">>>;
type Rights = { write: boolean; schedule: boolean };

export const FIRST_READING_COST = gridCost(DEFAULT_LEVEL, DEFAULT_SIZE * DEFAULT_SIZE);

function stageOf({ center, business, spacing, size }: Pick<KeywordMap, "center" | "business" | "spacing" | "size">): StageView {
  if (!center) return { size, street: null, home: { x: 0, y: 0 } };
  return { size, street: streetMap(center, spacing, size), home: business ? stepsFrom(center, business, spacing) : { x: 0, y: 0 } };
}

function nextOf(map: KeywordMap, t: DashboardT, { connectHref, scheduled, rights }: { connectHref: string | null; scheduled: ReadonlySet<string>; rights: Rights }): RankMapView["next"] {
  if (connectHref) return { text: t("nextConnect"), action: t("connect"), href: connectHref };
  if (rights.schedule && !scheduled.has(keywordKey(map.keyword)))
    return { text: t("nextSchedule"), action: t("nextScheduleAction"), href: `/app/grid/scheduled/new?q=${encodeURIComponent(map.keyword)}&n=${map.size}` };
  return { text: t("nextGrid"), action: t("nextGridAction"), href: `/app/grid?leitura=${encodeURIComponent(map.readings[0].id)}` };
}

function rankMapView(map: KeywordMap, t: DashboardT, day: (date: Date) => string, next: RankMapView["next"]): RankMapView {
  const change = mapChange(map);
  const direction = !change || !change.points ? "same" : change.points > 0 ? "up" : "down";
  const latestNote = !change ? t("mapFirst", { date: day(map.readings[0].readAt) }) : change.points ? t("pointsSince", { n: Math.abs(change.points), date: day(change.since) }) : t("sameSince", { date: day(change.since) });
  return {
    keyword: map.keyword,
    stage: stageOf(map),
    next,
    readings: map.readings.map((reading, index) => ({
      id: reading.id,
      day: day(reading.readAt),
      percent: `${reading.top3Percent}%`,
      pins: reading.pins,
      bands: reading.bands,
      note: index ? t("mapOlder", { date: day(reading.readAt) }) : latestNote,
      direction: index ? "same" : direction,
    })),
  };
}

function FirstMap({ businessId, first, balance, canWrite, t }: { businessId: string; first: FirstReadingData; balance: number; canWrite: boolean; t: DashboardT }) {
  const points = DEFAULT_SIZE * DEFAULT_SIZE;
  return (
    <section className="db-hero" aria-labelledby="db-first-title">
      <MapStage stage={stageOf({ center: first.center, business: first.center, spacing: DEFAULT_SPACING, size: DEFAULT_SIZE })} pins={null} label={t("mapOpenAria", { n: points })} />
      <div className="db-panel">
        <h2 id="db-first-title" className="db-panel-title">
          {t("firstTitle")}
        </h2>
        <p className="db-panel-text">{t("firstBody", { n: points })}</p>
        {canWrite ? (
          <FirstReading
            businessId={businessId}
            keyword={first.keyword}
            size={DEFAULT_SIZE}
            spacingKm={spacingKm(DEFAULT_SPACING)}
            credits={FIRST_READING_COST}
            balance={balance}
            mustAddCredits={isBillingOn() && balance < FIRST_READING_COST}
          />
        ) : (
          <p className="db-panel-text">{t("firstReadOnly")}</p>
        )}
      </div>
    </section>
  );
}

export type BusinessDashboardProps = { profile: HomeProfile; dashboard: Dashboard; steps: Step[]; connectHref: string | null; balance: number; rights: Rights; now: Date };

export async function BusinessDashboard({ profile, dashboard, steps, connectHref, balance, rights, now }: BusinessDashboardProps) {
  const [t, locale] = await Promise.all([getTranslations("app.dashboard"), getLocale()]);
  const day = (date: Date) => formatDate(date, locale, { day: "numeric", month: "short" }).replace(/ de |\.$/g, (match) => (match === "." ? "" : " "));
  const { maps, firstReading, scheduled, performance, health } = dashboard;
  return (
    <>
      {firstReading ? (
        <FirstMap key={profile.id} businessId={profile.id} first={firstReading} balance={balance} canWrite={rights.write} t={t} />
      ) : (
        <RankMap key={profile.id} maps={maps.map((map) => rankMapView(map, t, day, nextOf(map, t, { connectHref, scheduled, rights })))} />
      )}
      <StatCards profile={profile} performance={performance} health={health} connected={connectHref === null} locale={locale} day={day} />
      <NextSteps steps={steps} ago={relativeTime(locale, now)} />
    </>
  );
}
