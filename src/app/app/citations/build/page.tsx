import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { BUSINESS_PARAM, type PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { BuildHero } from "@/features/citation-tracker/hero";
import { trackerState } from "@/features/citation-tracker/store";
import { AddDirectory, TrackerRows } from "@/features/citation-tracker/tracker";
import { CitationTabs } from "@/features/citation-tracker/tabs";
import { EmptyCard, CardTop } from "@/features/reports/parts";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import Link from "@/ui/app/link";
import { PageHeader } from "@/ui/app/page-header";

import "@/features/reports/reports.css";
import "@/features/citations/citations.css";
import "@/features/citation-tracker/tracker.css";

export const dynamic = "force-dynamic";

const WEEK = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("citationBuilding")) } };
}

export default async function CitationBuildingPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/citations/build", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, locale] = await Promise.all([getTranslations("app.citationTracker"), getLocale()]);
  const state = await trackerState(scope.accountId, screen.business?.id ?? null);
  const header = (
    <PageHeader title={t("title")} lede={t("lede")}>
      <CitationTabs current="build" />
      <BusinessSelect />
    </PageHeader>
  );
  if (!state) {
    return (
      <div className="oml-page">
        {header}
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} />
      </div>
    );
  }
  const canEdit = can(scope.papel, "escrever");
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" });
  const dayName = (code: string) => {
    const index = WEEK.indexOf(code);
    if (index < 0) return code;
    const name = weekday.format(new Date(Date.UTC(2024, 0, 1 + index)));
    return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
  };
  const kit = { ...state.kit, hours: state.kit.hours.map((line) => line.replace(/^([A-Z]+) (\d{2}:\d{2})-(\d{2}:\d{2})$/, (_m, d: string, a: string, b: string) => `${dayName(d)} ${a}–${b}`)) };
  return (
    <div className="oml-page">
      {header}
      <BuildHero kit={kit} progress={state.progress} next={state.rows.find((r) => r.status === "todo") ?? null} t={t} />
      <section className="oml-card" aria-labelledby="ct-directories">
        <CardTop id="ct-directories" titulo={t("directoriesTitle")} nivel={2}>
          <a className="oml-btn3 oml-sm" href={`/app/citations/build/csv?${new URLSearchParams({ [BUSINESS_PARAM]: state.profile.id })}`} download>
            {t("csv")}
          </a>
        </CardTop>
        {state.lastNapCheck ? null : (
          <p className="oml-s">
            <Link href="/app/citations">{t("napLink")}</Link>
          </p>
        )}
        <TrackerRows key={state.profile.id} profileId={state.profile.id} rows={state.rows.map((r) => ({ id: r.id, name: r.name, signupUrl: r.signupUrl, custom: r.custom, status: r.status, listingUrl: r.listingUrl, notes: r.notes, recheck: r.recheck, napCheck: r.napCheck }))} canEdit={canEdit} />
        {canEdit ? (
          <details className="oml-fold oml-fold-line">
            <summary>{t("addTitle")}</summary>
            <AddDirectory key={state.profile.id} profileId={state.profile.id} />
          </details>
        ) : null}
      </section>
    </div>
  );
}
