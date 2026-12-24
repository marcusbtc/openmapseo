import { activeDiscount } from "@/features/billing/discount";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import type { PageQuery } from "@/features/businesses/address";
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
import { rateFor } from "@/features/gbp/prices";
import { readRankState } from "@/features/organic-rank/store";
import { clearKeywords, ehPais, DEPTH, suggestKeywords, type Device, type Pais } from "@/features/organic-rank/read";
import { RankTable } from "@/features/organic-rank/rank-table";
import { RankTrend } from "@/features/organic-rank/rank-trend";
import { currentScope } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import "@/features/organic-rank/rankings.css";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

const MAX_TREND_CHECKS = 8;

const LANGUAGE_COUNTRY: Record<string, Pais> = { "pt-BR": "BR", es: "MX", en: "US" };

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
  const profile = state.perfil;
  const city = profile?.city?.trim() || null;
  const settings = settingsOf(state.linhas);
  const setting = settings.find((option) => settingKey(option) === query.view) ?? settings[0];
  const rows = setting ? rowsOfSetting(state.linhas, setting) : [];
  const runs = setting ? state.runs.filter((run) => settingKey({ country: run.pais, device: run.dispositivo }) === settingKey(setting)).slice(-MAX_TREND_CHECKS) : [];
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const shortDay = dateFormatter(locale, { day: "numeric", month: "short" });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const settingName = (option: { country: Pais; device: Device }) => `${t(`countries.${option.country}`)} · ${t(`devices.${option.device}`)}`;

  const savedKeywords = state.ultimas.palavras.length
    ? state.ultimas.palavras
    : suggestKeywords([String(t.raw("suggest.one")), String(t.raw("suggest.two")), String(t.raw("suggest.three"))], profile?.category ?? null, city);
  const initialKeywords = typeof query.q === "string" ? clearKeywords([query.q, ...(state.ultimas.palavras.length ? savedKeywords : [])]) : savedKeywords;
  const initialCountry: Pais = state.ultimas.pais ?? (ehPais(LANGUAGE_COUNTRY[locale]) ? LANGUAGE_COUNTRY[locale] : "BR");

  const checkForm = {
    perfilId: profile?.id ?? "",
    initialKeywords,
    initialCountry,
    initialDevice: state.ultimas.dispositivo ?? "mobile",
    unitPrice: rateFor("posicaoOrganica"),
    discount: activeDiscount(new Date()),
    saldo: state.saldo,
    configured: state.configured,
    dominio: state.dominio ?? "",
  };

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>

      {!profile ? (
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("noProfileAction"), principal: true }} />
      ) : !state.dominio ? (
        <EmptyCard
          titulo={state.sharedSite ? t("sharedSiteTitle") : t("noSiteTitle")}
          texto={state.sharedSite ? t("sharedSiteText", { site: state.sharedSite }) : t("noSiteText")} acao={{ href: "/app/profile", rotulo: t("noSiteAction"), principal: true }} />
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
              <StandingHero rows={rows} domain={state.dominio} lastCheck={day.format(Math.max(...rows.map((row) => row.feitaEm.getTime())))} number={number} t={t}>
                <CheckDialog key={profile.id} {...checkForm} startOpen={typeof query.q === "string"} />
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
                <TrackRank key={profile.id} {...checkForm} />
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
