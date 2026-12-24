import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { screenTitle } from "@/demo/health";
import { startingScreen } from "@/features/businesses/business-screen";
import { MAIN_FIRST } from "@/features/businesses/main-id";
import { CLIENT_VIEW, VIEW_PARAM } from "@/features/pre-analysis/address";
import { presentHref } from "@/features/present/link";
import { ProposalForm } from "@/features/proposals/create-form";
import { RevokeProposalLink } from "@/features/proposals/revoke-button";
import { listPreAnalysisSnapshots, listProposals } from "@/features/proposals/store";
import "@/features/proposals/proposals.css";
import { can, sees } from "@/features/team/roles";
import { currentScope } from "@/features/team/scope";
import { db } from "@/platform/db/db";
import { PageHeader } from "@/ui/app/page-header";
import { formatDate } from "@/platform/i18n/dates";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("proposals")) } };
}

export default async function ProposalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const scope = await currentScope();
  if (!scope) return null;
  const sp = await searchParams;
  const screen = await startingScreen("/app/prospect-proposals", sp);
  if (screen.notice) return screen.notice;
  const [t, locale] = await Promise.all([getTranslations("app.proposals"), getLocale()]);
  const [proposals, snapshots, profiles] = await Promise.all([
    listProposals(scope.accountId, 100, scope.perfis),
    listPreAnalysisSnapshots(scope.accountId),
    db.googleProfile.findMany({ where: { accountId: scope.accountId, active: true }, orderBy: MAIN_FIRST, select: { id: true, name: true, city: true } }),
  ]);
  const date = (d: Date) => formatDate(d, locale, { day: "numeric", month: "short", year: "numeric" });
  const from = typeof sp.from === "string" ? sp.from : null;
  const sources = {
    profiles: profiles.filter((p) => sees(scope.perfis, p.id)).map((p) => ({ value: `profile:${p.id}`, label: [p.name, p.city].filter(Boolean).join(" · ") })),
    preAnalyses: snapshots.map((s) => ({ value: `pre:${s.id}`, label: t("preOption", { name: s.name, date: date(s.createdAt) }) })),
  };
  const initial = from && snapshots.some((s) => s.id === from) ? `pre:${from}` : screen.business ? `profile:${screen.business.id}` : (sources.preAnalyses[0]?.value ?? "");
  const canEdit = can(scope.papel, "escrever");
  return (
    <div className="oml-page">
      <PageHeader title={t("title")} lede={t("lede")} />
      <section className="oml-card" aria-labelledby="proposal-new">
        <div className="oml-col fg-head">
          <h2 className="oml-h2" id="proposal-new">
            {t("newTitle")}
          </h2>
          <p className="oml-s">{t("newLede")}</p>
        </div>
        <ProposalForm key={initial} sources={sources} initialSource={initial} language={locale} canEdit={canEdit} hideItems={sp[VIEW_PARAM] === CLIENT_VIEW} />
      </section>
      {sources.profiles.length || sources.preAnalyses.length ? (
        <section className="oml-card" aria-labelledby="proposal-present">
          <div className="oml-col fg-head">
            <h2 className="oml-h2" id="proposal-present">
              {t("presentTitle")}
            </h2>
            <p className="oml-s">{t("presentLede")}</p>
          </div>
          <form className="oml-row pp-present" method="get" action="/present" data-proposal-present-form="">
            <label className="oml-lb pp-present-source">
              {t("source")}
              <select key={initial} className="oml-in" name="from" defaultValue={initial}>
                {sources.profiles.length ? (
                  <optgroup label={t("sourceProfiles")}>
                    {sources.profiles.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
                {sources.preAnalyses.length ? (
                  <optgroup label={t("sourcePreAnalyses")}>
                    {sources.preAnalyses.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
            </label>
            <button type="submit" className="oml-btn2">
              {t("present")}
            </button>
          </form>
        </section>
      ) : null}
      <section className="oml-card" aria-labelledby="proposal-list">
        <h2 className="oml-h2" id="proposal-list">
          {t("listTitle")}
        </h2>
        {proposals.length ? (
          <ul className="oml-col pp-list">
            {proposals.map((p) => (
              <li key={p.id} className="oml-row pp-item" data-proposal={p.id}>
                <div className="oml-col pp-item-body">
                  <strong className="oml-p">{p.prospectName}</strong>
                  <span className="oml-s">
                    {[p.source === "profile" ? t("fromProfile") : t("fromPreAnalysis"), t(`languages.${p.language}`), date(p.createdAt), p.pagePath ? t("linkOn") : t("linkOff")].join(" · ")}
                  </span>
                </div>
                <div className="oml-row pp-actions">
                  <a className="oml-btn2 oml-sm" href={`/app/prospect-proposals/${encodeURIComponent(p.id)}/pdf`} target="_blank" rel="noopener noreferrer" data-proposal-pdf="">
                    {t("downloadPdf")}
                  </a>
                  <a className="oml-btn3 oml-sm" href={presentHref({ kind: "proposal", id: p.id })} data-proposal-present="">
                    {t("present")}
                  </a>
                  {p.pagePath ? (
                    <a className="oml-btn3 oml-sm" href={p.pagePath} target="_blank" rel="noopener noreferrer" data-proposal-link="">
                      {t("openLink")}
                    </a>
                  ) : null}
                  {p.pagePath && canEdit ? <RevokeProposalLink id={p.id} label={t("revoke")} busy={t("revoking")} /> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="oml-s">{t("empty")}</p>
        )}
      </section>
    </div>
  );
}
