import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import type { Translate } from "@/features/health/types";
import { siteDomain } from "@/features/reports/format";
import { EmptyCard } from "@/features/reports/parts";
import { businessSummary } from "@/features/reports/profile";
import { AuditFixes } from "@/features/site-audit/fix-list";
import { fixText } from "@/features/site-audit/fix-text";
import { openFixes } from "@/features/site-audit/fixes";
import { AuditHero } from "@/features/site-audit/hero";
import { QuickPages } from "@/features/site-audit/quick-pages";
import { latestAudit } from "@/features/site-audit/run";
import { RunAuditButton } from "@/features/site-audit/run-button";
import { CrawlFolds, crawlGroups, siteCrawlState, SitePages } from "@/features/site-crawl/section";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { screenTitle } from "@/demo/health";
import { CopyButton } from "@/ui/app/copy-button";
import { PageHeader } from "@/ui/app/page-header";

import "@/ui/state/state.css";
import "@/features/reports/reports.css";
import "@/features/site-audit/site-audit.css";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("siteAudit")) } };
}

export default async function SiteAuditPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/site-audit", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, tc, status, language, profile] = await Promise.all([
    getTranslations("app.siteAudit"),
    getTranslations("app.siteCrawl"),
    getTranslations("app.status"),
    getLocale(),
    businessSummary(scope.accountId, screen.business?.id ?? null),
  ]);
  const ts = status as unknown as Translate;
  const site = siteDomain(profile?.site);
  const canRun = can(scope.papel, "escrever");
  const [latest, crawl] = profile && site ? await Promise.all([latestAudit(scope.accountId, profile.id), siteCrawlState(scope.accountId, profile.id)]) : [null, null];
  const checks = latest?.result.checks ?? [];
  const groups = crawl ? crawlGroups(crawl, openFixes(checks).map((fix) => fix.check.id)) : [];
  const hasCopy = openFixes(checks).length > 0 || groups.length > 0;
  const errors = {
    sem_perfil: t("errors.sem_perfil"),
    sem_site: t("errors.sem_site"),
    endereco: t("errors.endereco"),
    fora_do_ar: t("errors.fora_do_ar"),
    site_bloqueado: t("blocked.title"),
    sem_leitura: t("errors.sem_leitura"),
    plano: t("errors.plano"),
    espera: t("errors.espera"),
    falhou: t("errors.falhou"),
  };

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>

      {!profile ? <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} /> : null}
      {profile && !site ? <EmptyCard titulo={t("noSiteTitle")} texto={t("noSiteText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} /> : null}
      {profile && site && crawl ? (
        <>
          <AuditHero
            latest={latest}
            site={site}
            business={{ name: profile.name, address: profile.address, phone: profile.phone }}
            action={canRun ? (
              <RunAuditButton key={profile.id}
                profileId={profile.id}
                texts={{ run: latest ? t("rerun") : t("run"), running: t("running"), wait: t("runWait"), free: t("runFree") }}
                errors={errors}
                blocked={{ title: t("blocked.title"), text: t("blocked.text"), fix: t("blocked.fix", { agent: "OpenMapSEO-Audit" }) }}
              />
            ) : null}
            t={t}
            ts={ts}
            language={language}
          />
          <div className="site-work" data-columns={latest ? 2 : 1}>
            {latest ? <AuditFixes checks={checks} copy={hasCopy ? <CopyButton text={fixText({ site, checks, groups, t, tc, language })} label={t("copyList")} /> : null} t={t} ts={ts} language={language} /> : null}
            {latest || crawl.latest ? <SitePages state={crawl} groups={groups} indexed={latest?.result.indexed ?? null} quickPages={latest ? <QuickPages pages={latest.result.pages} t={t} /> : null} /> : null}
          </div>
          {latest || crawl.latest ? (
            <div className="oml-folds">
              <CrawlFolds state={crawl} profileId={profile.id} canRun={canRun} />
              <details className="oml-fold oml-fold-box">
                <summary>{t("readTitle")}</summary>
                <p className="oml-s">{t("readText")}</p>
              </details>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
