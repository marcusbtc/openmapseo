import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { enginePrices } from "@/features/ai-overview/charges";
import { GRID_ENGINES, isAiCountry, isGridEngine, type AiCountry, type GridEngine } from "@/features/ai-overview/read";
import { readAiSchedule } from "@/features/ai-overview/schedule-store";
import { AiTabs } from "@/features/ai-overview/tabs";
import { AiGridForm } from "@/features/ai-grid/grid-form";
import { AiGridHistory, AiGridResult } from "@/features/ai-grid/grid-view";
import { aiGridBusiness, readAiGridState } from "@/features/ai-grid/store";
import { readPromptSet } from "@/features/ai-prompts/store";
import { discountInForce } from "@/features/gbp/prices";
import { EmptyCard } from "@/features/reports/parts";
import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/ui/app/business-address";
import { itemScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { currentScope } from "@/features/team/scope";
import { dateFormatter } from "@/platform/i18n/dates";
import { PageHeader } from "@/ui/app/page-header";
import { ViewOnlyNote, WriterOnly } from "@/ui/app/writer";

import "@/features/grid/grid.css";
import "@/features/reports/reports.css";
import "@/features/reports/tools.css";

export const dynamic = "force-dynamic";

const LANGUAGE_COUNTRY: Record<string, AiCountry> = { "pt-BR": "BR", es: "MX", en: "US" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("aiGrid")) } };
}

export default async function AiGridPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const params = await searchParams;
  const run = typeof params.run === "string" ? params.run : null;
  const screen = await itemScreen("/app/ai-overview/grid", params, run ? (accountId) => aiGridBusiness(accountId, run) : null);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, ta, locale] = await Promise.all([getTranslations("app.aiGrid"), getTranslations("app.aiOverview"), getLocale()]);
  const state = await readAiGridState(scope.accountId, screen.business?.id ?? null, run);
  const profile = state.profile;
  const [saved, schedule] = profile ? await Promise.all([readPromptSet(scope.accountId, profile.id), readAiSchedule(scope.accountId, profile.id)]) : [null, null];
  const prices = enginePrices();
  const enginePrice = Object.fromEntries(GRID_ENGINES.map((e) => [e, prices[e]])) as Record<GridEngine, number>;
  const format = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const day = (d: Date) => format.format(d);
  const engine = isGridEngine(params.engine) ? params.engine : null;
  const askedPrompt = typeof params.prompt === "string" ? params.prompt.slice(0, 200) : "";
  const initialPrompt = askedPrompt || state.current?.prompt || saved?.prompts[0] || "";
  const initialCountry: AiCountry = state.current?.country ?? (isAiCountry(LANGUAGE_COUNTRY[locale]) ? LANGUAGE_COUNTRY[locale] : "BR");

  return (
    <div className="oml-page gr">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>
      <AiTabs current="grid" />
      {!profile ? (
        <EmptyCard title={ta("noProfileTitle")} text={ta("noProfileText")} action={{ href: "/app/profile", label: ta("noProfileAction"), principal: true }} />
      ) : (
        <>
          <WriterOnly instead={<ViewOnlyNote />}>
            <AiGridForm
              key={profile.id}
              profileId={profile.id}
              prompts={saved?.prompts ?? []}
              initialPrompt={initialPrompt}
              initialEngines={state.current?.engines ?? ["ai_mode"]}
              initialCountry={initialCountry}
              enginePrice={enginePrice}
              discount={discountInForce()}
              balance={state.balance}
              configured={state.configured}
              hasPosition={state.position !== null}
              schedule={{ exists: schedule !== null, gridPrompt: schedule?.grid?.prompt ?? null }}
            />
          </WriterOnly>
          {state.current ? (
            <AiGridResult run={state.current} engine={engine} business={profile.name} day={day} />
          ) : (
            <section className="oml-empty" aria-label={t("emptyTitle")}>
              <p className="oml-p">{t("emptyTitle")}</p>
              <p className="oml-s">{t("emptyText")}</p>
            </section>
          )}
          <AiGridHistory runs={state.runs} current={state.current?.id ?? null} day={day} />
          <details className="oml-fold oml-fold-box">
            <summary>{ta("readTitle")}</summary>
            <p className="oml-s">{t("readText")}</p>
          </details>
        </>
      )}
    </div>
  );
}
