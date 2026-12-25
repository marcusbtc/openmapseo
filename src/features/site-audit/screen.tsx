import { getLocale, getTranslations } from "next-intl/server";

import type { Translate } from "@/features/health/types";
import { siteDomain } from "@/features/reports/format";
import { EmptyCard } from "@/features/reports/parts";
import { businessSummary } from "@/features/reports/profile";
import { CrawlFolds, crawlGroups, siteCrawlState, SitePages, type CrawlTranslator } from "@/features/site-crawl/section";
import { CopyButton } from "@/ui/app/copy-button";

import { AuditFixes } from "./fix-list";
import { fixText } from "./fix-text";
import { AuditHero } from "./hero";
import { QuickPages } from "./quick-pages";
import { auditSide, type AuditState, type SiteAudit } from "./reading";
import { latestAudit } from "./run";
import { ViewSwitch } from "./view-switch";
import type { AuditTranslator } from "./words";

import "@/ui/state/state.css";
import "@/features/reports/reports.css";
import "./site-audit.css";

async function readAudit(accountId: string, businessId: string | null, asked: unknown): Promise<AuditState> {
  const profile = await businessSummary(accountId, businessId);
  if (!profile) return { kind: "noProfile" };
  const site = siteDomain(profile.site);
  if (!site) return { kind: "noSite" };
  const [latest, crawl] = await Promise.all([latestAudit(accountId, profile.id), siteCrawlState(accountId, profile.id)]);
  return { ...auditSide(latest, asked, profile.address), site, profile, crawl };
}

function CopyFixes(list: Parameters<typeof fixText>[0]) {
  return list.fixes.length || list.groups.length ? <CopyButton text={fixText(list)} label={list.t("copyList")} /> : null;
}

function AuditFolds({ audit, canRun, t }: { audit: SiteAudit; canRun: boolean; t: AuditTranslator }) {
  return (
    <div className="oml-folds">
      <CrawlFolds state={audit.crawl} profileId={audit.profile.id} canRun={canRun} />
      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t(audit.view === "shop" ? "shopReadText" : "readText")}</p>
      </details>
    </div>
  );
}

function AuditSections({ audit, canRun, texts }: { audit: SiteAudit; canRun: boolean; texts: { t: AuditTranslator; tc: CrawlTranslator; ts: Translate; language: string } }) {
  const { site, crawl, view, latest, reading } = audit;
  const { t } = texts;
  const groups = crawlGroups(crawl, reading?.fixes.map((fix) => fix.check.id) ?? [], view);
  const everRead = latest !== null || crawl.latest !== null;
  return (
    <>
      {latest ? <ViewSwitch view={view} latest={latest} t={t} /> : null}
      <AuditHero audit={audit} canRun={canRun} {...texts} />
      <div className="site-work" data-columns={reading ? 2 : 1}>
        {reading ? <AuditFixes view={view} reading={reading} copy={<CopyFixes site={site} fixes={reading.fixes} groups={groups} {...texts} />} {...texts} /> : null}
        {everRead ? <SitePages state={crawl} groups={groups} view={view} indexed={latest?.result.indexed ?? null} quickPages={latest ? <QuickPages pages={latest.result.pages} t={t} /> : null} /> : null}
      </div>
      {everRead ? <AuditFolds audit={audit} canRun={canRun} t={t} /> : null}
    </>
  );
}

export async function SiteAuditScreen({ accountId, businessId, asked, canRun }: { accountId: string; businessId: string | null; asked: unknown; canRun: boolean }) {
  const [audit, t, tc, ts, language] = await Promise.all([
    readAudit(accountId, businessId, asked),
    getTranslations("app.siteAudit"),
    getTranslations("app.siteCrawl"),
    getTranslations("app.status"),
    getLocale(),
  ]);
  if (audit.kind === "noProfile" || audit.kind === "noSite") {
    return <EmptyCard titulo={t(`${audit.kind}Title`)} texto={t(`${audit.kind}Text`)} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} />;
  }
  return <AuditSections audit={audit} canRun={canRun} texts={{ t, tc, ts: ts as unknown as Translate, language }} />;
}
