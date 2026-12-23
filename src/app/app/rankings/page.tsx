import { activeDiscount } from "@/features/billing/discount";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { EmptyCard, MapTile } from "@/features/reports/parts";
import { TrackRank } from "@/features/organic-rank/track-button";
import { screenTitle } from "@/demo/health";
import { rateFor } from "@/features/gbp/prices";
import { readRankState } from "@/features/organic-rank/store";
import { clearKeywords, ehPais, DEPTH, summarize, suggestKeywords, type Pais } from "@/features/organic-rank/read";
import { RankTable } from "@/features/organic-rank/rank-table";
import { RankTrend } from "@/features/organic-rank/rank-trend";
import { currentScope } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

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
  const summary = summarize(state.linhas);
  const has = summary.palavras > 0;
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const dayHour = dateFormatter(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });

  const savedKeywords = state.ultimas.palavras.length
    ? state.ultimas.palavras
    : suggestKeywords([String(t.raw("suggest.one")), String(t.raw("suggest.two")), String(t.raw("suggest.three"))], profile?.category ?? null, city);
  const initialKeywords = typeof query.q === "string" ? clearKeywords([query.q, ...(state.ultimas.palavras.length ? savedKeywords : [])]) : savedKeywords;
  const initialCountry: Pais = state.ultimas.pais ?? (ehPais(LANGUAGE_COUNTRY[locale]) ? LANGUAGE_COUNTRY[locale] : "BR");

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
          <p className="oml-s cx-report-font">
            {t("profileLine", { name: profile.name })} · <span className="oml-mono">{state.dominio}</span>
            {has && state.linhas[0] ? ` · ${t("lastCheck", { when: day.format(state.linhas[0].feitaEm) })}` : null}
          </p>

          {has ? (
            <div className="oml-g4 cx-tool-stats">
              <MapTile rotulo={t("keywordsTile")} valor={summary.palavras} nota={t("keywordsTileNote", { outside: summary.fora, max: DEPTH })} />
              {summary.media === null ? null : <MapTile rotulo={t("averageLabel")} valor={number.format(summary.media)} nota={t("averageNote")} />}
              <MapTile rotulo={t("top3Label")} valor={summary.top3} nota={t("top10Note", { n: summary.top10 })} />
              <MapTile rotulo={t("movedLabel")} valor={`+${summary.rose} / −${summary.dropped}`} nota={t("movedNote")} />
            </div>
          ) : null}

          <TrackRank
            key={profile.id}
            perfilId={profile.id}
            initialKeywords={initialKeywords}
            initialCountry={initialCountry}
            initialDevice={state.ultimas.dispositivo ?? "mobile"}
            unitPrice={rateFor("posicaoOrganica")}
            discount={activeDiscount(new Date())}
            saldo={state.saldo}
            configured={state.configured}
            dominio={state.dominio}
            empty={has ? undefined : t("tableEmpty")}
          />

          {has ? <RankTable rows={state.linhas} t={t} day={day} /> : null}

          {state.runs.length ? <RankTrend runs={state.runs} t={t} dayHour={dayHour} number={number} /> : null}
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
