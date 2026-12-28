import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import type { PageQuery } from "@/ui/app/business-address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { EmptyCard } from "@/features/reports/parts";
import { CheckDialog } from "@/features/organic-rank/check-dialog";
import { FocusList } from "@/features/organic-rank/focus-list";
import { LadderGuide } from "@/features/organic-rank/ladder";
import { rowsOfSetting, settingKey, settingsOf } from "@/features/organic-rank/standing";
import { StandingHero } from "@/features/organic-rank/standing-hero";
import { TrackRank } from "@/features/organic-rank/track-button";
import { screenTitle } from "@/demo/health";
import { discountInForce, rateFor } from "@/features/gbp/prices";
import { readRankState } from "@/features/organic-rank/store";
import { clearKeywords, isCountry, DEPTH, suggestKeywords, type Device, type Country } from "@/features/organic-rank/read";
import { RankTable } from "@/features/organic-rank/rank-table";
import { RankTrend } from "@/features/organic-rank/rank-trend";
import { currentScope } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import "@/features/organic-rank/rankings.css";
import { dateFormatter } from "@/platform/i18n/dates";
import { ViewOnlyNote, WriterOnly } from "@/ui/app/writer";

export const dynamic = "force-dynamic";

const MAX_TREND_CHECKS = 8;

const LANGUAGE_COUNTRY: Record<string, Country> = { "pt-BR": "BR", es: "MX", en: "US" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("rankings")) } };
}

export default async function RankPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const query = await searchParams;
  const screen = await businessScreen("/app/rankings", query);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale] = await Promise.all([getTranslations("app.rankings"), getLocale()]);
  const state = await readRankState(scope.accountId, screen.business?.id ?? null);
  const profile = state.profile;
  const city = profile?.city?.trim() || null;
  const settings = settingsOf(state.rows);
  const setting = settings.find((option) => settingKey(option) === query.view) ?? settings[0];
  const rows = setting ? rowsOfSetting(state.rows, setting) : [];
  const runs = setting ? state.runs.filter((run) => settingKey({ country: run.country, device: run.device }) === settingKey(setting)).slice(-MAX_TREND_CHECKS) : [];
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const shortDay = dateFormatter(locale, { day: "numeric", month: "short" });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const settingName = (option: { country: Country; device: Device }) => `${t(`countries.${option.country}`)} · ${t(`devices.${option.device}`)}`;

  const savedKeywords = state.latest.keywords.length
    ? state.latest.keywords
    : suggestKeywords([String(t.raw("suggest.one")), String(t.raw("suggest.two")), String(t.raw("suggest.three"))], profile?.category ?? null, city);
  const initialKeywords = typeof query.q === "string" ? clearKeywords([query.q, ...(state.latest.keywords.length ? savedKeywords : [])]) : savedKeywords;
  const initialCountry: Country = state.latest.country ?? (isCountry(LANGUAGE_COUNTRY[locale]) ? LANGUAGE_COUNTRY[locale] : "BR");

  const checkForm = {
    profileId: profile?.id ?? "",
    initialKeywords,
    initialCountry,
    initialDevice: state.latest.device ?? "mobile",
    unitPrice: rateFor("posicaoOrganica"),
    discount: discountInForce(),
    balance: state.balance,
    configured: state.configured,
    domain: state.domain ?? "",
  };

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>

      {!profile ? (
        <EmptyCard title={t("noProfileTitle")} text={t("noProfileText")} action={{ href: "/app/profile", label: t("noProfileAction"), principal: true }} />
      ) : !state.domain ? (
        <EmptyCard
          title={state.sharedSite ? t("sharedSiteTitle") : t("noSiteTitle")}
          text={state.sharedSite ? t("sharedSiteText", { site: state.sharedSite }) : t("noSiteText")} action={{ href: "/app/profile", label: t("noSiteAction"), principal: true }} />
      ) : (
        <>
          {settings.length > 1 ? (
            <nav className="oml-seg rk-settings" aria-label={t("settingLabel")}>
              {settings.map((option) => (
                <Link key={settingKey(option)} href={`/app/rankings?view=${settingKey(option)}`} aria-current={option === setting ? "page" : undefined}>
                  {settingName(option)}
                </Link>
              ))}
            </nav>
          ) : null}

          {setting ? (
            <>
              <StandingHero rows={rows} domain={state.domain} lastCheck={day.format(Math.max(...rows.map((row) => row.checkedAt.getTime())))} number={number} t={t}>
                <WriterOnly>
                  <CheckDialog key={profile.id} {...checkForm} startOpen={typeof query.q === "string"} />
                </WriterOnly>
              </StandingHero>
              <div className={runs.length > 1 ? "rk-pair" : undefined}>
                <FocusList rows={rows} t={t} />
                {runs.length > 1 ? <RankTrend runs={runs} t={t} shortDay={shortDay} /> : null}
              </div>
              <RankTable rows={rows} t={t} day={day} setting={settingName(setting)} />
            </>
          ) : (
            <div className="rk-start">
              <section className="oml-card" aria-labelledby="rk-start-title">
                <div className="rk-title">
                  <h2 className="oml-h2" id="rk-start-title">
                    {t("startTitle")}
                  </h2>
                  <p className="oml-p">{t("startText")}</p>
                </div>
                <WriterOnly instead={<ViewOnlyNote />}>
                  <TrackRank key={profile.id} {...checkForm} />
                </WriterOnly>
              </section>
              <LadderGuide t={t} />
            </div>
          )}
          <details className="oml-fold oml-fold-box">
            <summary>{t("readTitle")}</summary>
            <p className="oml-s">{t("readText", { max: DEPTH })}</p>
            <p className="oml-s">
              {t("sourcePrefix")} <Link href="/app/keywords">{t("sourceLink")}</Link> · <Link href="/app/grid">{t("gridLink")}</Link>
            </p>
          </details>
        </>
      )}
    </div>
  );
}
