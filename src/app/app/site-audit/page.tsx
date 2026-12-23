import { AlertCircle, AlertTriangle, CheckCircle2, ClipboardCheck, FileSearch, FileWarning, Gauge, Globe, MinusCircle, Wrench, Zap } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { RunAuditButton } from "@/features/site-audit/run-button";
import { CrawlSection } from "@/features/site-crawl/section";
import { can } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { EmptyCard, MapTile, CardTop } from "@/features/reports/parts";
import { CHECKS, type CheckState, type CheckResult } from "@/features/site-audit/analyze";
import { latestAudit } from "@/features/site-audit/run";
import { screenTitle } from "@/demo/health";
import { siteDomain } from "@/features/reports/format";
import { businessSummary } from "@/features/reports/profile";

import "@/features/reports/reports.css";
import "@/features/reports/tools.css";
import type { PageQuery } from "@/features/businesses/address";
import { businessScreen } from "@/features/businesses/business-screen";
import { BusinessSelect } from "@/features/businesses/business-select";
import { PageHeader } from "@/ui/app/page-header";
import { dateFormatter } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("siteAudit")) } };
}

const TOM: Record<CheckState, string> = { ok: "oml-ok", parcial: "oml-warn", falta: "oml-bad", sem_dados: "" };
const CHECK_STATE_ATTR: Record<CheckState, string> = { ok: "ok", parcial: "partial", falta: "missing", sem_dados: "no-data" };

function StateIcon({ state }: { state: CheckState | null }) {
  const props = { size: 18, strokeWidth: 1.85, "aria-hidden": true as const };
  if (state === "ok") return <CheckCircle2 {...props} className="cx-audit-state-icon oml-ok" />;
  if (state === "parcial") return <AlertTriangle {...props} className="cx-audit-state-icon oml-warn" />;
  if (state === "falta") return <AlertCircle {...props} className="cx-audit-state-icon oml-bad" />;
  return <MinusCircle {...props} className="cx-audit-state-icon cx-audit-state-none" />;
}

function path(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname === "/" ? u.hostname.replace(/^www\./, "") : `${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}

export default async function SiteAuditPage({ searchParams }: { searchParams: Promise<PageQuery> }) {
  const screen = await businessScreen("/app/site-audit", await searchParams);
  if (screen.notice) return screen.notice;
  const scope = await currentScope();
  if (!scope) return null;
  const [t, language] = await Promise.all([getTranslations("app.siteAudit"), getLocale()]);
  const profile = await businessSummary(scope.accountId, screen.business?.id ?? null);
  const site = siteDomain(profile?.site);
  const latest = profile && site ? await latestAudit(scope.accountId, profile.id) : null;
  const r = latest?.result ?? null;
  const canRun = can(scope.papel, "escrever");

  const detail = (c: CheckResult) => {
    const v = { ...(c.values ?? {}) };
    if (c.id === "nap" && typeof v.missing === "string")
      v.missing = v.missing
        .split(",")
        .filter(Boolean)
        .map((k) => t(`napField.${k as "name" | "phone" | "address"}`))
        .join(", ");
    return t(`detail.${c.detail}` as "detail.napOk", v);
  };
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
  const dateTime = latest ? dateFormatter(language, { dateStyle: "medium", timeStyle: "short" }).format(latest.em) : null;
  const variation = r && latest?.anterior !== null && latest?.anterior !== undefined ? r.score - latest.anterior : null;
  const vel = r?.speed ?? null;

  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")}>
        <BusinessSelect />
      </PageHeader>

      {!profile ? (
        <EmptyCard titulo={t("noProfileTitle")} texto={t("noProfileText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} />
      ) : !site ? (
        <EmptyCard titulo={t("noSiteTitle")} texto={t("noSiteText")} acao={{ href: "/app/profile", rotulo: t("openProfile"), principal: true }} />
      ) : (
        <section className="oml-card cx-audit-run" aria-labelledby="auditoria-rodada">
          <p className="oml-p cx-report-font cx-audit-site" id="auditoria-rodada">
            <Globe size={15} strokeWidth={1.85} aria-hidden="true" />
            <span>
              <span className="oml-mono">{site}</span> · {dateTime ? t("lastRun", { date: dateTime }) : t("neverRun")}
            </span>
          </p>
          {canRun ? (
            <RunAuditButton key={profile.id}
              profileId={profile.id}
              rotulo={r ? t("rerun") : t("run")}
              rodando={t("running")}
              errors={errors}
              blocked={{ title: t("blocked.title"), text: t("blocked.text"), fix: t("blocked.fix", { agent: "OpenMapSEO-Audit" }) }}
            />
          ) : null}
        </section>
      )}
      {r ? (
        <>
          <div className="oml-g4 cx-tool-stats">
            <MapTile rotulo={t("scoreLabel")} valor={String(r.score)} nota={variation ? t("scoreChange", { v: `${variation > 0 ? "+" : "−"}${Math.abs(variation)}` }) : t("scoreNote")} icon={<Gauge size={15} strokeWidth={1.85} />} accent />
            {r.indexed === null || r.indexed === undefined ? null : <MapTile rotulo={t("indexedLabel")} valor={r.indexed.toLocaleString(language)} nota={t("indexedNote")} icon={<FileSearch size={15} strokeWidth={1.85} />} />}
            {vel ? (
              <MapTile
                rotulo={t("speedLabel")}
                valor={vel.source === "psi" ? String(vel.score) : (vel.ms / 1000).toLocaleString(language, { maximumFractionDigits: 1 })}
                nota={vel.source === "tempo" ? t("speedNoteTime") : t("speedNotePsi")}
                icon={<Zap size={15} strokeWidth={1.85} />}
              />
            ) : null}
            <MapTile rotulo={t("fixLabel")} valor={String(r.toFix)} nota={t("fixNote")} icon={<Wrench size={15} strokeWidth={1.85} />} />
          </div>

          <section className="oml-card" aria-labelledby="auditoria-checagens">
            <CardTop id="auditoria-checagens" titulo={t("checksTitle")} nivel={2} icon={<ClipboardCheck size={15} strokeWidth={1.85} />}>
              <span className="oml-s">{t("checksCount", { n: CHECKS.length })}</span>
            </CardTop>
            <ul className="cx-report-list">
              {CHECKS.map((id) => {
                const c = r.checks.find((x) => x.id === id);
                return (
                    <li key={id} className="oml-li" data-state={c ? CHECK_STATE_ATTR[c.state] : "not-run"}>
                      <StateIcon state={c?.state ?? null} />
                    <div className="oml-col cx-report-text">
                      <span className="oml-h3">{t(`checks.${id}.title`)}</span>
                      <span className="oml-s">{c ? detail(c) : t(`checks.${id}.text`)}</span>
                    </div>
                    {c ? <span className={`oml-chip cx-report-state ${TOM[c.state]}`}>{t(`state.${c.state}`)}</span> : null}
                  </li>
                );
              })}
            </ul>
          </section>

          {r.pages.length ? (
            <section className="oml-card cx-report-card-table" aria-labelledby="auditoria-paginas">
              <CardTop id="auditoria-paginas" titulo={t("pagesTitle")} nivel={2} icon={<FileWarning size={15} strokeWidth={1.85} />} />
              <div className="oml-t-scroll" role="region" aria-label={t("pagesTitle")} tabIndex={0}>
                <table className="oml-t">
                  <thead>
                    <tr>
                      <th scope="col">{t("colPage")}</th>
                      <th scope="col">{t("colProblem")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.pages.map((p) => (
                      <tr key={p.url}>
                        <th scope="row" className="oml-mono cx-report-font">
                          <a href={p.url} target="_blank" rel="noopener noreferrer nofollow">
                            {path(p.url)}
                          </a>
                        </th>
                        <td>{p.problems.map((x) => t(`problem.${x}`)).join(" · ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <p className="oml-s">{t("pagesEmpty")}</p>
          )}
        </>
      ) : null}

      {profile && site ? <CrawlSection accountId={scope.accountId} profileId={profile.id} canRun={canRun} /> : null}

      <details className="oml-fold oml-fold-box">
        <summary>{t("readTitle")}</summary>
        <p className="oml-s">{t("readText")}</p>
      </details>
    </div>
  );
}
