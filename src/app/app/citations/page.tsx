import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import type { PageQuery } from "@/ui/app/business-address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { CHECK_TTL_MIN } from "@/features/citations/check";
import { VerifyNow } from "@/features/citations/check-now";
import { countryDirectories } from "@/features/citations/directories";
import { CitationHero } from "@/features/citations/hero";
import { HostedOffer } from "@/features/citations/hosted-offer";
import { businessCountry } from "@/features/citations/nap";
import { laneItems, standingOf } from "@/features/citations/standing";
import { readCitationsState } from "@/features/citations/store";
import { CheckHistory, FixList } from "@/features/citations/work";
import { quote } from "@/features/gbp/prices";
import { EmptyCard } from "@/features/reports/parts";
import { currentScope } from "@/features/team/scope";
import { dateFormatter } from "@/platform/i18n/dates";
import { PageHeader } from "@/ui/app/page-header";
import { WriterOnly } from "@/ui/app/writer";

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
      <BusinessSelect />
    </PageHeader>
  );
  if (!state.profile || !state.nap) {
    return (
      <div className="oml-page">
        {header}
        <EmptyCard title={t("noProfileTitle")} text={t("noProfileText")} action={{ href: "/app/profile", label: t("openProfile"), principal: true }} />
      </div>
    );
  }

  const { profile, nap, balance, checks } = state;
  const [latest, previous] = checks;
  const dateTime = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const day = dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" });
  const lanes = latest ? laneItems(latest.result) : null;
  const directories = countryDirectories(businessCountry(nap.phone, nap.address)).map((d) => ({ id: d.id, name: d.name, url: d.signupUrl, title: null }));

  return (
    <div className="oml-page">
      {header}
      <CitationHero nap={nap} lanes={lanes} standing={latest ? standingOf(latest.result, previous?.result ?? null) : null} total={directories} t={t}>
        <WriterOnly>
          <VerifyNow key={profile.id} profileId={profile.id} credits={quote("citacoes")} balance={balance} freeRepeatMinutes={CHECK_TTL_MIN} lastCheck={latest ? day.format(latest.checkedAt) : null} />
        </WriterOnly>
      </CitationHero>
      {latest && lanes ? (
        <>
          <FixList result={latest.result} t={t} />
          <CheckHistory checks={checks} t={t} format={(date) => dateTime.format(date)} />
        </>
      ) : null}
      <HostedOffer accountId={scope.accountId} profileId={profile.id} />
      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t("readText")}</p>
      </details>
    </div>
  );
}
