import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { enginePrices } from "@/features/ai-overview/charges";
import { GRID_ENGINES, isAiCountry, isGridEngine, type AiCountry, type GridEngine } from "@/features/ai-overview/read";
import { readAiSchedule } from "@/features/ai-overview/schedule-store";
import { AiTabs } from "@/features/ai-overview/tabs";
import { AiGridForm } from "@/features/ai-grid/grid-form";
import { AiGridHistory, AiGridResult } from "@/features/ai-grid/grid-view";
import { readAiGridState } from "@/features/ai-grid/store";
import { readPromptSet } from "@/features/ai-prompts/store";
import { activeDiscount } from "@/features/billing/discount";
import { EmptyCard } from "@/features/reports/parts";
import { screenTitle } from "@/demo/health";
import { clientGuard } from "@/features/team/guard";
import { requireUser } from "@/platform/auth/session";
import { dateFormatter } from "@/platform/i18n/dates";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/grid/grid.css";
import "@/features/reports/reports.css";
import "@/features/reports/tools.css";

export const dynamic = "force-dynamic";

const LANGUAGE_COUNTRY: Record<string, AiCountry> = { "pt-BR": "BR", es: "MX", en: "US" };

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("aiGrid")) } };
}

type Search = { run?: string; engine?: string; prompt?: string };

export default async function AiGridPage({ searchParams }: { searchParams: Promise<Search> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const [user, t, ta, locale, params] = await Promise.all([requireUser(), getTranslations("app.aiGrid"), getTranslations("app.aiOverview"), getLocale(), searchParams]);
  const state = await readAiGridState(user.accountId, undefined, typeof params.run === "string" ? params.run : null);
  const profile = state.profile;
  const [saved, schedule] = profile ? await Promise.all([readPromptSet(user.accountId, profile.id), readAiSchedule(user.accountId, profile.id)]) : [null, null];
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
      <PageHeader title={t("title")} lede={t("lede")} />
      <AiTabs current="grid" />
      {!profile ? (
        <EmptyCard titulo={ta("noProfileTitle")} texto={ta("noProfileText")} acao={{ href: "/app/profile", rotulo: ta("noProfileAction"), principal: true }} />
      ) : (
        <>
          <AiGridForm
            profileId={profile.id}
            prompts={saved?.prompts ?? []}
            initialPrompt={initialPrompt}
            initialEngines={state.current?.engines ?? ["ai_mode"]}
            initialCountry={initialCountry}
            enginePrice={enginePrice}
            discount={activeDiscount(new Date())}
            balance={state.balance}
            configured={state.configured}
            hasPosition={state.position !== null}
            schedule={{ exists: schedule !== null, gridPrompt: schedule?.grid?.prompt ?? null }}
          />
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
