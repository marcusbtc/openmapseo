import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";

import { HealthTracking } from "@/features/tracking/blocks";
import { PrimaryPicker } from "@/features/businesses/main-business";
import { ReadNow } from "@/features/health/read-now";
import { NoReading, NoProfile, HealthScreenContent, readingDay } from "@/features/health/screen";
import { readTexts } from "@/features/health/read-copy";
import type { Translate } from "@/features/health/types";
import { screenTitle } from "@/demo/health";
import { readHealthState } from "@/features/health/store";
import { auditProfile, dailyProgress, buildScreen } from "@/features/health/health";

import "@/features/businesses/businesses.css";
import "@/ui/state/state.css";
import "@/features/health/screen.css";

import { auth } from "@/platform/auth/auth";
import { currentScope } from "@/features/team/scope";
import { can, sees } from "@/features/team/roles";
import { RecommendationsPanel } from "@/features/recommendations/panel";
import "@/features/recommendations/recommendations.css";
import { prisma } from "@/platform/db/prisma";

import { setPrimaryAction } from "@/features/businesses/actions";
import { context } from "@/platform/app-context";
import { clientGuard } from "@/features/team/guard";
import { PageHeader } from "@/ui/app/page-header";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("health")) } };
}

export const dynamic = "force-dynamic";

function Header({ titulo, lede, children }: { titulo: string; lede?: string; children?: ReactNode }) {
  return (
    <PageHeader title={titulo} lede={lede}>
      {children}
    </PageHeader>
  );
}

export default async function HealthPage() {
  const lockout = await clientGuard();
  if (lockout) return lockout;
  const c = await context();
  if (!c) return null;
  const [tt, tstat, locale] = await Promise.all([getTranslations("app.health"), getTranslations("app.status"), getLocale()]);
  const t = tt as unknown as Translate;
  const ts = tstat as unknown as Translate;

  const state = c.accountId ? await readHealthState(c.accountId) : null;
  if (!state || !state.profile) {
    return (
      <div className="oml-page">
        <Header titulo={t("title")} />
        <div className="health-stack">
          <NoProfile t={t} />
        </div>
      </div>
    );
  }

  const { profile, balance } = state;
  const [session, comGoogle, scope] = await Promise.all([auth(), prisma.connectedAccount.count({ where: { accountId: c.accountId!, network: "GOOGLE_BUSINESS" } }), currentScope()]);
  const role = session?.user?.role;
  const selector = (
    <PrimaryPicker options={state.perfis.filter((p) => sees(scope?.perfis ?? null, p.id))} atual={profile.id} swap={setPrimaryAction} podeEditar={(role === "CLIENT_ADMIN" || role === "SUPER_ADMIN") && !!scope && can(scope.papel, "escrever")} comGoogle={comGoogle > 0} />
  );
  const readItems = state.readings.flatMap((l) => (l.profile ? [{ ...l, perfil: l.profile, em: readingDay(l.readAt), nota: auditProfile(l.profile).nota }] : []));
  const latest = readItems[readItems.length - 1] ?? null;
  const reading = <ReadNow profileId={profile.id} t={readTexts(t, balance, latest !== null)} destaque />;

  const automatic = <HealthTracking accountId={c.accountId!} perfilId={profile.id} />;
  const nextSteps = <RecommendationsPanel accountId={c.accountId!} profileId={profile.id} canRun={scope ? can(scope.papel, "escrever") : false} />;

  if (!latest) {
    return (
      <div className="oml-page">
        <Header titulo={t("title")}>
          {selector}
        </Header>
        <NoReading nome={profile.name} t={t} leitura={reading} />
        {nextSteps}
        {automatic}
      </div>
    );
  }

  const screenData = buildScreen(latest.perfil, dailyProgress(readItems), "leitura");
  return (
    <div className="oml-page">
      <Header titulo={t("title")} lede={t("ledeReal", { name: screenData.nome })}>
        {selector}
      </Header>
      <HealthScreenContent tela={screenData} t={t} ts={ts} locale={locale} lidaEm={latest.readAt} leitura={reading} storage={`openmapseo:saude:manual:${profile.id}`} rodape={
          <>
            {nextSteps}
            {automatic}
          </>
        }
      />
    </div>
  );
}
