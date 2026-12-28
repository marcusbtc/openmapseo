import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { EmptyCard } from "@/features/reports/parts";
import { VerifyAi } from "@/features/ai-overview/check-button";
import { CheckTrend } from "@/features/ai-overview/check-trend";
import { DialogButton } from "@/features/ai-overview/dialog-frame";
import { FocusList } from "@/features/ai-overview/focus-list";
import { scheduleData } from "@/features/ai-overview/schedule-data";
import { AiSchedulePanel } from "@/features/ai-overview/schedule-panel";
import { readAiSchedule } from "@/features/ai-overview/schedule-store";
import { hourLabel, weekdayNames } from "@/features/campaigns/campaigns-screen";
import { DEFAULT_TIME_ZONE } from "@/features/campaigns/model";
import { screenTitle } from "@/demo/health";
import { SourceShares, VoiceShares } from "@/features/ai-overview/shares";
import { AiTabs } from "@/features/ai-overview/tabs";
import { answersOf } from "@/features/ai-overview/visibility";
import { VisibilityHero } from "@/features/ai-overview/visibility-hero";
import { readAiOverviewState } from "@/features/ai-overview/store";
import { clearSearches, MAX_SEARCHES, isAiEngine, isAiCountry, suggestSearches, type AiCountry } from "@/features/ai-overview/read";
import { readPromptSet } from "@/features/ai-prompts/store";
import { enginePrices } from "@/features/ai-overview/charges";
import { discountInForce } from "@/features/gbp/prices";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import type { PageQuery } from "@/ui/app/business-address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { currentScope } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";
import { dateFormatter } from "@/platform/i18n/dates";
import { ViewOnlyNote, WriterOnly } from "@/ui/app/writer";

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
  const state = await readAiOverviewState(scope.accountId, screen.business?.id ?? null);
  const [saved, promptSet] = state.profile ? await Promise.all([readAiSchedule(scope.accountId, state.profile.id), readPromptSet(scope.accountId, state.profile.id)]) : [null, null];
  const enginePrice = enginePrices();
  const profile = state.profile;
  const answers = answersOf(state.rows);
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const shortDay = dateFormatter(locale, { day: "numeric", month: "short" });

  const savedSearches = state.latest.searches.length
    ? state.latest.searches
    : promptSet?.prompts.length
      ? promptSet.prompts.slice(0, MAX_SEARCHES)
      : suggestSearches([String(t.raw("suggest.one")), String(t.raw("suggest.two")), String(t.raw("suggest.three"))], profile?.category ?? null, profile?.city?.trim() || null);
  const initialSearches = typeof query.q === "string" ? clearSearches([query.q, ...(state.latest.searches.length ? savedSearches : [])]) : savedSearches;
  const initialEngines = state.latest.engines.filter(isAiEngine);
  const initialCountry: AiCountry = state.latest.country ?? (isAiCountry(LANGUAGE_COUNTRY[locale]) ? LANGUAGE_COUNTRY[locale] : "BR");
  const tc = await getTranslations("app.campaigns");
  const schedule = saved ? scheduleData(saved, { tc, locale }) : null;

  const checkForm = {
    profileId: profile?.id ?? "",
    initialSearches,
    initialEngines,
    initialCountry,
    enginePrice,
    discount: discountInForce(),
    balance: state.balance,
    configured: state.configured,
  };

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      <AiTabs current="checks" />

      {!profile ? (
        <EmptyCard title={t("noProfileTitle")} text={t("noProfileText")} action={{ href: "/app/profile", label: t("noProfileAction"), principal: true }} />
      ) : answers.length ? (
        <>
          <VisibilityHero answers={answers} business={profile.name} day={day} t={t}>
            <WriterOnly>
              <DialogButton key={profile.id} label={t("checkAgain")} title={t("formTitle")} main startOpen={typeof query.q === "string"}>
                <VerifyAi {...checkForm} />
              </DialogButton>
            </WriterOnly>
          </VisibilityHero>
          <div className="ai-pair">
            <FocusList answers={answers} business={profile.name} locale={locale} t={t} />
            <VoiceShares answers={answers} business={profile.name} t={t} />
            <CheckTrend runs={state.runs} shortDay={shortDay} t={t}>
              <div className="ai-next">
                <p className="oml-s">{schedule ? `${schedule.when} · ${schedule.active ? t("schedule.next", { when: schedule.next }) : t("schedule.paused")}` : t("schedule.none")}</p>
                <WriterOnly>
                  <DialogButton key={profile.id} label={schedule ? t("schedule.change") : t("schedule.open")} title={t("schedule.title")}>
                    <AiSchedulePanel
                      profileId={profile.id}
                      schedule={schedule}
                      initialSearches={initialSearches}
                      initialEngines={initialEngines}
                      initialCountry={initialCountry}
                      enginePrice={enginePrice}
                      gridCost={saved?.grid ? saved.grid.size * saved.grid.size * saved.grid.engines.reduce((sum, engine) => sum + enginePrice[engine], 0) : 0}
                      discount={checkForm.discount}
                      weekdays={weekdayNames(locale)}
                      hours={Array.from({ length: 24 }, (_, h) => hourLabel(h, locale))}
                      defaultTimeZone={DEFAULT_TIME_ZONE}
                    />
                  </DialogButton>
                </WriterOnly>
              </div>
            </CheckTrend>
            <SourceShares answers={answers} site={profile.site} t={t} />
          </div>
        </>
      ) : (
        <WriterOnly instead={<ViewOnlyNote />}>
          <VerifyAi key={profile.id} {...checkForm} previewFor={profile.name} />
        </WriterOnly>
      )}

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
