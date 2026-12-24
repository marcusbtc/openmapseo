import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { markedDirectories } from "@/features/citation-tracker/store";
import { CitationTabs } from "@/features/citation-tracker/tabs";
import { CHECK_TTL_MIN } from "@/features/citations/check";
import { VerifyNow } from "@/features/citations/check-now";
import { countryDirectories } from "@/features/citations/directories";
import { CitationHero } from "@/features/citations/hero";
import { businessCountry } from "@/features/citations/nap";
import { laneItems, standingOf } from "@/features/citations/standing";
import { readCitationsState } from "@/features/citations/store";
import { CheckHistory, FixList, NextDirectories } from "@/features/citations/work";
import { quote } from "@/features/gbp/prices";
import { EmptyCard } from "@/features/reports/parts";
import { currentScope } from "@/features/team/scope";
import { dateFormatter } from "@/platform/i18n/dates";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/citations/citations.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("citations")) } };
}

export default async function CitationsPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/citations", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale] = await Promise.all([getTranslations("app.citations"), getLocale()]);
  const state = await readCitationsState(scope.accountId, screen.business?.id ?? null);
  const header = (
    <PageHeader title={t("title")} lede={t("lede")}>
      <CitationTabs current="check" />
      <BusinessSelect />
    </PageHeader>
  );
  if (!state.perfil || !state.nap) {
    return (
      <div className="oml-page">
        {header}
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} />
      </div>
    );
  }

  const { perfil, nap, saldo, checks } = state;
  const [latest, previous] = checks;
  const marked = await markedDirectories(scope.accountId, perfil.id);
  const dateTime = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const lanes = latest ? laneItems(latest.result) : null;
  const directories = countryDirectories(businessCountry(nap.phone, nap.address)).map((d) => ({ id: d.id, name: d.nome, url: d.cadastro, title: null }));

  return (
    <div className="oml-page">
      {header}
      <CitationHero nap={nap} lanes={lanes} standing={latest ? standingOf(latest.result, previous?.result ?? null) : null} total={directories} t={t}>
        <VerifyNow key={perfil.id} profileId={perfil.id} credits={quote("citacoes")} balance={saldo} freeRepeatMinutes={CHECK_TTL_MIN} lastCheck={latest ? day.format(latest.feitaEm) : null} />
      </CitationHero>
      {latest && lanes ? (
        <>
          <div className="cit-pair">
            <FixList result={latest.result} t={t} />
            <NextDirectories missing={lanes.missing.filter((item) => !marked.has(item.id))} submitted={lanes.missing.filter((item) => marked.get(item.id) === "submitted").length} t={t} />
          </div>
          <CheckHistory checks={checks} t={t} format={(date) => dateTime.format(date)} />
        </>
      ) : null}
      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t("readText")}</p>
      </details>
    </div>
  );
}
