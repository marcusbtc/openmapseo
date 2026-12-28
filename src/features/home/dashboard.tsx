import { getLocale, getTranslations } from "next-intl/server";

import { DEFAULT_LEVEL, DEFAULT_SIZE, DEFAULT_SPACING, gridCost } from "@/features/grid/model";
import { spacingKm } from "@/features/grid/lattice";

import type { Dashboard, FirstReading as FirstReadingData } from "./dashboard-data";
import { keywordKey, type KeywordMap, type Step } from "./dashboard-model";
import { FirstReading } from "./first-reading";
import { MapStage } from "./map-stage";
import type { HomeProfile } from "./model";
import { NextSteps } from "./next-steps";
import { RankMap, type RankMapView } from "./rank-map";
import { rankMapView, shortDay, type DashboardT } from "./rank-map-view";
import { relativeTime } from "./relative-time";
import { StatCards } from "./stat-cards";
import { stageOf } from "./street-map";

type Rights = { write: boolean; schedule: boolean; connect: boolean };

export const firstReadingCost = () => gridCost(DEFAULT_LEVEL, DEFAULT_SIZE * DEFAULT_SIZE);

function nextOf(map: KeywordMap, t: DashboardT, { connectHref, scheduled, rights }: { connectHref: string | null; scheduled: ReadonlySet<string>; rights: Rights }): RankMapView["next"] {
  if (connectHref && rights.connect) return { text: t("nextConnect"), action: t("connect"), href: connectHref };
  if (rights.schedule && !scheduled.has(keywordKey(map.keyword)))
    return { text: t("nextSchedule"), action: t("nextScheduleAction"), href: `/app/grid/scheduled/new?q=${encodeURIComponent(map.keyword)}&n=${map.size}` };
  return { text: t("nextGrid"), action: t("nextGridAction"), href: `/app/grid?leitura=${encodeURIComponent(map.readings[0].id)}` };
}

function FirstMap({ businessId, first, balance, canWrite, t }: { businessId: string; first: FirstReadingData; balance: number; canWrite: boolean; t: DashboardT }) {
  const points = DEFAULT_SIZE * DEFAULT_SIZE;
  const credits = firstReadingCost();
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
            credits={credits}
            balance={balance}
            mustAddCredits={balance < credits}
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
  const day = shortDay(locale);
  const { maps, firstReading, scheduled, performance, health } = dashboard;
  return (
    <>
      {firstReading ? (
        <FirstMap key={profile.id} businessId={profile.id} first={firstReading} balance={balance} canWrite={rights.write} t={t} />
      ) : (
        <RankMap key={profile.id} maps={maps.map((map) => rankMapView(map, t, day, nextOf(map, t, { connectHref, scheduled, rights })))} />
      )}
      <StatCards rating={profile.rating} reviews={profile.reviewCount} performance={performance} health={health} connected={connectHref === null} locale={locale} day={day} />
      <NextSteps steps={steps} canWrite={rights.write} ago={relativeTime(locale, now)} />
    </>
  );
}
