import { activeDiscount } from "@/features/billing/discount";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { EmptyCard } from "@/features/reports/parts";
import { VerifyAi } from "@/features/ai-overview/check-button";
import { AnswerList, CheckTiles, CheckTrend, ChecksTable, VoiceShares } from "@/features/ai-overview/check-results";
import { scheduleData } from "@/features/ai-overview/schedule-data";
import { AiSchedulePanel } from "@/features/ai-overview/schedule-panel";
import { readAiSchedule } from "@/features/ai-overview/schedule-store";
import { hourLabel, weekdayNames } from "@/features/campaigns/campaigns-screen";
import { DEFAULT_TIME_ZONE } from "@/features/campaigns/model";
import { screenTitle } from "@/demo/health";
import { AiTabs } from "@/features/ai-overview/tabs";
import { Tips } from "@/features/ai-overview/tips";
import { shareOfVoice } from "@/features/ai-overview/mentions";
import { siteDomain } from "@/features/reports/format";
import { readAiOverviewState } from "@/features/ai-overview/store";
import { clearSearches, MAX_SEARCHES, ehMotorIa, isAiCountry, summarize, suggestSearches, type AiCountry } from "@/features/ai-overview/read";
import { readPromptSet } from "@/features/ai-prompts/store";
import { enginePrices } from "@/features/ai-overview/charges";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { currentScope } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

const LANGUAGE_COUNTRY: Record<string, AiCountry> = { "pt-BR": "BR", es: "MX", en: "US" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("aiOverview")) } };
}

export default async function AiOverviewPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const query = await searchParams;
  const screen = await businessScreen("/app/ai-overview", query);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale] = await Promise.all([getTranslations("app.aiOverview"), getLocale()]);
  const real = await readAiOverviewState(scope.accountId, screen.business?.id ?? null);
  const [saved, promptSet] = real.profile ? await Promise.all([readAiSchedule(scope.accountId, real.profile.id), readPromptSet(scope.accountId, real.profile.id)]) : [null, null];
  const enginePrice = enginePrices();
  const state = real;
  const profile = real.profile;
  const shown = profile;
  const actualCity = profile?.city?.trim() || null;
  const city = shown?.city?.trim() || null;
  const site = siteDomain(shown?.site);
  const summary = summarize(state.linhas);
  const analyzed = state.linhas.flatMap((l) => (l.leitura?.hasAnswer && l.leitura.mentions ? [{ cited: l.leitura.cited, mentions: l.leitura.mentions }] : []));
  const voices = profile ? shareOfVoice(analyzed, profile.name, 8) : [];
  const has = summary.verificadas > 0;
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });

  const savedSearches = state.ultimas.buscas.length
    ? state.ultimas.buscas
    : promptSet?.prompts.length
      ? promptSet.prompts.slice(0, MAX_SEARCHES)
      : suggestSearches([String(t.raw("suggest.one")), String(t.raw("suggest.two")), String(t.raw("suggest.three"))], profile?.category ?? null, actualCity);
  const initialSearches = typeof query.q === "string" ? clearSearches([query.q, ...(state.ultimas.buscas.length ? savedSearches : [])]) : savedSearches;
  const initialEngines = state.ultimas.motores.filter(ehMotorIa);
  const initialCountry: AiCountry = state.ultimas.country ?? (isAiCountry(LANGUAGE_COUNTRY[locale]) ? LANGUAGE_COUNTRY[locale] : "BR");
  const tc = await getTranslations("app.campaigns");
  const schedule = saved ? scheduleData(saved, { tc, locale, day }) : null;

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      <AiTabs current="checks" />

      {!profile ? (
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("noProfileAction"), principal: true }} />
      ) : null}
      {!shown ? null : (
        <>
          <p className="oml-s cx-report-font">
            {t("profileLine", { name: shown.name })}
            {city ? ` · ${t("city", { city })}` : null}
            {site ? ` · ${site}` : null}
            {has && state.linhas[0] ? ` · ${t("lastCheck", { when: day.format(state.linhas[0].feitaEm) })}` : null}
          </p>

          {has ? <CheckTiles t={t} summary={summary} /> : null}
          {summary.mostCited ? (
            <p className="oml-s cx-tool-meta">
              {t("topLabel")}: {summary.mostCited.nome} · {t("topTimes", { n: summary.mostCited.vezes })}
            </p>
          ) : null}
          {voices.length > 1 ? <VoiceShares t={t} voices={voices} /> : null}

          {profile ? (
            <VerifyAi
              key={profile.id}
              profileId={profile.id}
              initialSearches={initialSearches}
              initialEngines={initialEngines}
              initialCountry={initialCountry}
              enginePrice={enginePrice}
              discount={activeDiscount(new Date())}
              saldo={state.balance}
              configured={state.configured}
              empty={has ? undefined : t("tableEmpty")}
            />
          ) : null}

          {profile ? (
            <AiSchedulePanel
              key={`${profile.id}:schedule`}
              profileId={profile.id}
              schedule={schedule}
              initialSearches={initialSearches}
              initialEngines={initialEngines}
              initialCountry={initialCountry}
              enginePrice={enginePrice}
              gridCost={saved?.grid ? saved.grid.size * saved.grid.size * saved.grid.engines.reduce((sum, engine) => sum + enginePrice[engine], 0) : 0}
              discount={activeDiscount(new Date())}
              weekdays={weekdayNames(locale)}
              hours={Array.from({ length: 24 }, (_, h) => hourLabel(h, locale))}
              defaultTimeZone={DEFAULT_TIME_ZONE}
            />
          ) : null}

          {has ? <ChecksTable t={t} rows={state.linhas} /> : null}

          {state.linhas.some((l) => l.leitura?.hasAnswer) ? <AnswerList t={t} rows={state.linhas} /> : null}
          {state.runs.length ? <CheckTrend t={t} runs={state.runs} day={day} /> : null}
        </>
      )}

      <Tips t={t} />
      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t("readText")}</p>
        <p className="oml-s">
          {t("sourcePrefix")} <Link href="/app/keywords">{t("sourceLink")}</Link>
        </p>
      </details>
    </div>
  );
}
