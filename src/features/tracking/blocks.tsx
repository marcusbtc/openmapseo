import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import Link from "@/ui/app/link";

import { keywordSchedules } from "@/features/campaigns/store";
import { gridHistory, listTrackings } from "@/features/tracking/store";
import { auth } from "@/platform/auth/auth";
import { hasPermission } from "@/features/team/scope";
import { gridSize, DEFAULT_SIZE } from "@/features/grid/model";
import { healthCredits } from "@/features/health/health";

import { TrackingSchedule } from "./schedule";
import { GridHistory } from "./grid-history";
import { currentChoice, scheduleTexts, type Translate } from "./copy";

import "./tracking.css";
import { dateFormatter } from "@/platform/i18n/dates";

async function canEdit(): Promise<boolean> {
  const session = await auth();
  const role = session?.user?.role;
  return (role === "CLIENT_ADMIN" || role === "SUPER_ADMIN") && (await hasPermission("gerirConta"));
}

export async function readGridTracking(accountId: string, profileId: string, keyword: string) {
  const [schedules, points, edit] = await Promise.all([keywordSchedules(accountId, profileId), gridHistory(accountId, profileId, keyword), canEdit()]);
  const asked = keyword.toLocaleLowerCase();
  const others = new Map(schedules.filter((s) => s.active && s.keyword.toLocaleLowerCase() !== asked).map((s) => [s.keyword.toLocaleLowerCase(), { palavra: s.keyword, tamanho: s.size }]));
  return { keyword, edit, points, mine: schedules.filter((s) => s.keyword.toLocaleLowerCase() === asked), others: [...others.values()] };
}

type GridTrackingView = Awaited<ReturnType<typeof readGridTracking>>;

export async function GridRepeat({ tracking: { keyword, edit, mine }, size }: { tracking: GridTrackingView; size: number }) {
  const [tt, locale] = await Promise.all([getTranslations("app.tracking"), getLocale()]);
  const t = tt as unknown as Translate;
  const when = (date: Date, timeZone: string) => dateFormatter(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }).format(date);
  return (
    <section className="oml-card gr-repeat" aria-labelledby="gr-repeat-title" data-tracking="grid">
      <h2 id="gr-repeat-title" className="oml-h3">
        {t("repeatTitle")}
      </h2>
      {mine.length ? (
        <ul className="tracking-schedules">
          {mine.map((s) => (
            <li key={s.campaignId} data-tracking="campaign">
              <span>{s.active ? t("scheduleNext", { frequency: t(`scheduleFrequency.${s.frequency}`), date: when(s.nextAt, s.timeZone) }) : t("schedulePaused")}</span>
              {edit ? (
                <Link className="oml-btn3 oml-sm" href={`/app/grid/scheduled/${encodeURIComponent(s.campaignId)}`}>
                  {t("scheduleEdit")}
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <p className="oml-s">{t("scheduleNone", { keyword })}</p>
      )}
      {edit && !mine.length ? (
        <div className="oml-row">
          <Link className="oml-btn2 oml-sm" href={`/app/grid/scheduled/new?q=${encodeURIComponent(keyword)}&n=${gridSize(size) ?? DEFAULT_SIZE}`} data-tracking="new-campaign">
            {t("scheduleCreate")}
          </Link>
        </div>
      ) : null}
      {!edit ? <p className="oml-s tracking-status">{t("ownerOnly")}</p> : null}
    </section>
  );
}

export async function GridOverTime({ tracking: { keyword, points, others } }: { tracking: GridTrackingView }) {
  const [tt, locale] = await Promise.all([getTranslations("app.tracking"), getLocale()]);
  const t = tt as unknown as Translate;
  return (
    <section className="oml-card gr-over-time" aria-labelledby="gr-over-time-title">
      <h2 id="gr-over-time-title" className="oml-h2">
        {t("historyTitle")}
      </h2>
      <GridHistory pontos={points} palavra={keyword} others={others} t={t} locale={locale} />
    </section>
  );
}

export async function HealthTracking({ accountId, perfilId }: { accountId: string; perfilId: string }) {
  const [list, edit, tt, locale] = await Promise.all([listTrackings(accountId, perfilId, "saude"), canEdit(), getTranslations("app.tracking"), getLocale()]);
  const t = tt as unknown as Translate;
  const current = list[0] ?? null;
  const texts = scheduleTexts(t, { lede: t("healthLede"), creditos: healthCredits(), atual: current, locale });
  return (
    <details className="oml-fold oml-fold-box">
      <summary>{texts.titulo}</summary>
      <TrackingSchedule profileId={perfilId} t={texts} tipo="saude" atual={currentChoice(current)} podeEditar={edit} />
    </details>
  );
}
