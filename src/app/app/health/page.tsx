import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import { HealthTracking } from "@/features/tracking/blocks";
import { PrimaryPicker } from "@/features/businesses/main-business";
import { businessForPage } from "@/features/businesses/scoped-business";
import { ReadNow } from "@/features/health/read-now";
import { NoReading, NoProfile, HealthScreenContent } from "@/features/health/screen";
import { readTexts } from "@/features/health/read-copy";
import type { Translate } from "@/features/health/types";
import { screenTitle } from "@/demo/health";
import { readHealthState } from "@/features/health/store";
import { buildScreen } from "@/features/health/health";
import { pastReadings } from "@/features/health/history-section";
import { OlderReading, PastReadingNotice, RefusedNotice } from "@/features/health/history-view";
import { ComparisonCard } from "@/features/health/history-compare";
import { switchHealthBusiness } from "@/features/health/switch-business";

import "@/features/businesses/businesses.css";
import "@/ui/state/state.css";
import "@/features/health/screen.css";
import "@/features/health/history.css";

import { auth } from "@/platform/auth/auth";
import { currentScope } from "@/features/team/scope";
import { can, sees } from "@/features/team/roles";
import { RecommendationsPanel } from "@/features/recommendations/panel";
import "@/features/recommendations/recommendations.css";
import { prisma } from "@/platform/db/prisma";

import { context } from "@/platform/app-context";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("health")) } };
}

export const dynamic = "force-dynamic";

type Search = Record<string, string | string[] | undefined>;

function Header({ titulo, lede, children }: { titulo: string; lede?: string; children?: ReactNode }) {
  return (
    <PageHeader title={titulo} lede={lede}>
      {children}
    </PageHeader>
  );
}

function Plain({ t, children }: { t: Translate; children: ReactNode }) {
  return (
    <div className="oml-page">
      <Header titulo={t("title")} />
      <div className="health-stack">{children}</div>
    </div>
  );
}

export default async function HealthPage({ searchParams }: { searchParams: Promise<Search> }) {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const c = await context();
  if (!c) return null;
  const [tt, tstat, locale, query] = await Promise.all([getTranslations("app.health"), getTranslations("app.status"), getLocale(), searchParams]);
  const t = tt as unknown as Translate;
  const ts = tstat as unknown as Translate;

  const requested = await businessForPage(query.business);
  if (requested.state === "refused") {
    return (
      <Plain t={t}>
        <RefusedNotice message={t("history.refusedBusiness")} href="/app/health" linkText={t("history.openMain")} />
      </Plain>
    );
  }
  const state = c.accountId && requested.state === "found" ? await readHealthState(c.accountId, requested.business.id) : null;
  if (!state || !state.profile) {
    return (
      <Plain t={t}>
        <NoProfile t={t} />
      </Plain>
    );
  }

  const { profile, balance } = state;
  const accountId = c.accountId!;
  const [session, comGoogle, scope] = await Promise.all([auth(), prisma.connectedAccount.count({ where: { accountId, network: "GOOGLE_BUSINESS" } }), currentScope()]);
  const role = session?.user?.role;
  const selector = (
    <PrimaryPicker options={state.perfis.filter((p) => sees(scope?.perfis ?? null, p.id))} atual={profile.id} swap={switchHealthBusiness} podeEditar={role === "CLIENT_ADMIN" || role === "SUPER_ADMIN"} comGoogle={comGoogle > 0} />
  );
  const past = await pastReadings({ accountId, profileId: profile.id, address: query.business === undefined ? {} : { business: profile.id }, query, t, locale });
  const latest = past.shown?.profile ? { profile: past.shown.profile, readAt: past.shown.readAt, id: past.shown.id } : null;
  const reading = <ReadNow t={readTexts(t, balance, latest !== null)} destaque />;

  const automatic = <HealthTracking accountId={accountId} perfilId={profile.id} />;
  const nextSteps = <RecommendationsPanel accountId={accountId} profileId={profile.id} canRun={scope ? can(scope.papel, "escrever") : false} />;
  const back = <Link className="oml-btn" href={past.latestHref}>{t("history.openLatest")}</Link>;
  const storage = `openmapseo:saude:manual:${profile.id}`;
  const view = past.view;

  if (view.kind !== "latest") {
    return (
      <div className="oml-page">
        <Header titulo={t("title")} lede={t("ledeReal", { name: profile.name })}>
          {selector}
        </Header>
        {view.kind === "refused" ? <RefusedNotice message={t("history.refusedReading")} href={past.latestHref} linkText={t("history.openLatest")} /> : null}
        {view.kind === "same" ? <p className="oml-notice">{t("history.sameReading")}</p> : null}
        {view.kind === "compare" ? <ComparisonCard comparison={view.comparison} t={t} ts={ts} locale={locale} latestHref={past.latestHref} /> : null}
        {view.kind === "reading" && view.reading.profile ? (
          <HealthScreenContent
            tela={buildScreen(view.reading.profile, [], "leitura")}
            t={t}
            ts={ts}
            locale={locale}
            lidaEm={view.reading.readAt}
            leitura={back}
            storage={storage}
            pontos={past.points}
            aviso={<PastReadingNotice readAt={view.reading.readAt} latestHref={past.latestHref} locale={locale} t={t} />}
            historico={past.history}
          />
        ) : null}
        {view.kind === "reading" && !view.reading.profile ? <OlderReading reading={view.reading} t={t} ts={ts} locale={locale} latestHref={view.reading.id === past.latestId ? null : past.latestHref} /> : null}
        {view.kind === "reading" && view.reading.profile ? null : past.history}
      </div>
    );
  }

  if (!latest) {
    return (
      <div className="oml-page">
        <Header titulo={t("title")}>
          {selector}
        </Header>
        <NoReading nome={profile.name} t={t} leitura={reading} />
        {past.history}
        {nextSteps}
        {automatic}
      </div>
    );
  }

  const screenData = buildScreen(latest.profile, [], "leitura");
  const notLatest = latest.id === past.latestId ? undefined : <PastReadingNotice readAt={latest.readAt} latestHref={past.latestHref} locale={locale} t={t} />;
  return (
    <div className="oml-page">
      <Header titulo={t("title")} lede={t("ledeReal", { name: screenData.nome })}>
        {selector}
      </Header>
      <HealthScreenContent tela={screenData} t={t} ts={ts} locale={locale} lidaEm={latest.readAt} leitura={reading} storage={storage} pontos={past.points} aviso={notLatest} historico={past.history} rodape={
          <>
            {nextSteps}
            {automatic}
          </>
        }
      />
    </div>
  );
}
