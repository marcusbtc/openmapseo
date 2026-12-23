import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import Link from "@/ui/app/link";

import { keywordSchedules } from "@/features/campaigns/store";
import { gridHistory, listTrackings, primaryProfile } from "@/features/tracking/store";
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

export async function GridTracking({ accountId, palavra: keyword, tamanho }: { accountId: string; palavra: string; tamanho: number }) {
  const profile = await primaryProfile(accountId);
  if (!profile) return null;
  const [schedules, points, edit, tt, locale] = await Promise.all([keywordSchedules(accountId, profile.id), gridHistory(accountId, profile.id, keyword), canEdit(), getTranslations("app.tracking"), getLocale()]);
  const t = tt as unknown as Translate;
  const side = gridSize(tamanho) ?? DEFAULT_SIZE;
  const same = (a: string) => a.toLocaleLowerCase() === keyword.toLocaleLowerCase();
  const mine = schedules.filter((s) => same(s.keyword));
  const seen = new Set<string>();
  const others = schedules.filter((s) => s.active && !same(s.keyword) && !seen.has(s.keyword.toLocaleLowerCase()) && seen.add(s.keyword.toLocaleLowerCase())).map((s) => ({ palavra: s.keyword, tamanho: s.size }));
  const when = dateFormatter(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="oml-folds">
      <details className="oml-fold oml-fold-box">
        <summary>{t("title")}</summary>
        <div className="tracking" data-tracking="grid">
          <p className="oml-s tracking-text">{t("campaignLede", { keyword })}</p>
          {mine.length ? (
            <ul className="tracking-campaigns">
              {mine.map((s) => (
                <li key={s.campaignId} className="oml-s" data-tracking="campaign">
                  {s.active ? t("campaignNext", { frequency: t(`campaignFrequency.${s.frequency}`), date: when.format(s.nextAt) }) : t("campaignPaused")}
                </li>
              ))}
            </ul>
          ) : (
            <p className="oml-s">{t("campaignNone")}</p>
          )}
          <div className="oml-row">
            {edit ? (
              <Link className="oml-btn2 oml-sm" href={`/app/campaigns/new?q=${encodeURIComponent(keyword)}&n=${side}`} data-tracking="new-campaign">
                {t("campaignCreate")}
              </Link>
            ) : null}
            <Link className="oml-btn3 oml-sm" href="/app/campaigns">
              {t("campaignAll")}
            </Link>
          </div>
          {!edit ? <p className="oml-s tracking-status">{t("ownerOnly")}</p> : null}
        </div>
      </details>
      <details className="oml-fold oml-fold-box">
        <summary>{t("historyTitle")}</summary>
        <GridHistory pontos={points} palavra={keyword} others={others} t={t} locale={locale} />
      </details>
    </div>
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
