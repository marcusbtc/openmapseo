"use client";

import { Tags } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import { EnginePanel, type PanelTexts } from "@/features/engines/engine-panel";
import { SavedAt } from "@/features/engines/saved-at";
import { CategoriesWindow, useCategoriesEdit } from "@/features/profile-edit/categories-editor";
import { EditNotice } from "@/features/profile-edit/edit-window";
import Link from "@/ui/app/link";

import type { AnalysisRow, Comparison, OwnCategory, RowState } from "./compare";

export type Others =
  | { kind: "ready"; total: number; rows: AnalysisRow[]; savedAt: string; until: string }
  | { kind: "offer"; params: Record<string, string>; cost: number; balance: number; running: string | null; texts: PanelTexts };

export type KeywordReading = { id: string; keyword: string; date: string; comparison: Comparison; others: Others | null };

type OwnChip = Pick<OwnCategory, "label" | "role">;

type Add = { allowed: boolean; pending: boolean; adding: string | null; add: (name: string) => void };

const bold = { b: (text: ReactNode) => <b>{text}</b> };

export type CategoriesCardProps = {
  profileId: string;
  businessName: string;
  own: OwnChip[];
  additionalRead: boolean;
  stale: boolean;
  canEdit: boolean;
  canRun: boolean;
  keywords: KeywordReading[];
  firstGrid: { size: number; cost: number };
};

export function CategoriesCard({ profileId, businessName, own, additionalRead, stale, canEdit, canRun, keywords, firstGrid }: CategoriesCardProps) {
  const t = useTranslations("app.profileCategories");
  const { edit, open, add, opening, adding } = useCategoriesEdit(profileId);
  const [chosen, setChosen] = useState<string | null>(null);
  const shown = keywords.find((k) => k.id === chosen) ?? keywords[0];

  return (
    <CategoriesFrame
      own={own}
      additionalRead={additionalRead}
      action={
        canEdit ? (
          <button type="button" className="oml-btn2 oml-sm" onClick={open} disabled={edit.pending} aria-busy={opening && !adding} data-categories-edit="">
            {opening && !adding ? t("loading") : t("edit")}
          </button>
        ) : null
      }
    >
      {stale ? <p className="oml-s">{t("stale")}</p> : null}
      <EditNotice edit={edit} />
      <div className="pc-compare" data-categories="compare">
        <h3 className="oml-h3">{t("compareTitle")}</h3>
        {shown ? (
          <>
            <Keywords keywords={keywords} shown={shown.id} choose={setChosen} />
            <KeywordComparison key={shown.id} reading={shown} adds={{ allowed: canEdit, pending: edit.pending, adding, add }} />
          </>
        ) : (
          <>
            <p className="pc-say">{t(canRun ? "noGrid" : "noGridReader")}</p>
            {canRun ? (
              <Link className="oml-btn pc-run" href={`/app/grid?n=${firstGrid.size}`}>
                {t("runGrid", { points: firstGrid.size * firstGrid.size, n: firstGrid.cost })}
              </Link>
            ) : null}
          </>
        )}
      </div>
      <CategoriesWindow profileId={profileId} businessName={businessName} edit={edit} />
    </CategoriesFrame>
  );
}

export function CategoriesFrame({ own, additionalRead = true, action, busy = false, children }: { own: OwnChip[]; additionalRead?: boolean; action?: ReactNode; busy?: boolean; children?: ReactNode }) {
  const t = useTranslations("app.profileCategories");
  const nav = useTranslations("app.nav");
  const primary = own.find((c) => c.role === "primary");
  const additional = own.filter((c) => c.role === "additional");
  return (
    <section className="oml-card pc" id="categories" aria-labelledby="categories-title" aria-busy={busy || undefined} data-profile="categories">
      <div className="oml-row oml-sp">
        <h2 className="oml-h2 oml-section-title" id="categories-title">
          <span className="oml-section-icon" aria-hidden="true">
            <Tags size={15} strokeWidth={1.8} />
          </span>
          {nav("categories")}
        </h2>
        {action}
      </div>
      <dl className="pc-own">
        <dt>{t("primary")}</dt>
        <dd>{primary ? <span className="oml-chip pc-chip pc-chip--main">{primary.label}</span> : <span className="oml-s pc-none">{t("none")}</span>}</dd>
        <dt>{t("additional")}</dt>
        <dd>
          {additional.length ? (
            additional.map((c) => (
              <span key={c.label} className="oml-chip pc-chip">
                {c.label}
              </span>
            ))
          ) : (
            <span className="oml-s pc-none">{t(busy ? "loading" : additionalRead ? "none" : "notRead")}</span>
          )}
        </dd>
      </dl>
      {children}
    </section>
  );
}

function Keywords({ keywords, shown, choose }: { keywords: KeywordReading[]; shown: string; choose: (id: string) => void }) {
  const t = useTranslations("app.profileCategories");
  if (keywords.length === 1) return <p className="oml-s">{t("oneKeyword", { keyword: keywords[0].keyword })}</p>;
  return (
    <div className="pc-keywords" role="group" aria-label={t("keywords")}>
      {keywords.map((k) => (
        <button key={k.id} type="button" className="pc-keyword" aria-pressed={k.id === shown} onClick={() => choose(k.id)}>
          {k.keyword}
        </button>
      ))}
    </div>
  );
}

function KeywordComparison({ reading, adds }: { reading: KeywordReading; adds: Add }) {
  const t = useTranslations("app.profileCategories");
  const { comparison, others } = reading;
  const { total, businesses, rows } = comparison;
  return (
    <>
      <p className="pc-say" aria-live="polite">
        <Sentence comparison={comparison} />
      </p>
      {rows.length ? (
        <div className="oml-t-scroll">
          <table className="oml-t pc-table">
            <thead>
              <tr>
                <th scope="col">{t("colCategory")}</th>
                <th scope="col" className="oml-t-num pc-wide">
                  {t("colBusinesses")}
                </th>
                <th scope="col" className="oml-t-num">
                  {t("colPins")}
                </th>
                <th scope="col">{t("colProfile")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.category} data-state={row.state}>
                  <td>{row.category}</td>
                  <td className="oml-t-num pc-wide">{t("ofTotal", { n: row.businesses, total: businesses.length })}</td>
                  <td className="oml-t-num">{t("ofTotal", { n: row.points, total })}</td>
                  <td>
                    <InProfile category={row.category} state={row.state} suggested={row.suggested} adds={adds} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {businesses.length ? (
        <details className="oml-fold oml-fold-line">
          <summary>{t("seeBusinesses", { n: businesses.length })}</summary>
          <div className="oml-t-scroll">
            <table className="oml-t pc-table">
              <thead>
                <tr>
                  <th scope="col">{t("colBusiness")}</th>
                  <th scope="col" className="pc-wide">
                    {t("colMain")}
                  </th>
                  <th scope="col">{t("colTop3")}</th>
                </tr>
              </thead>
              <tbody>
                {businesses.map((b, i) => (
                  <tr key={`${i}-${b.name}`}>
                    <td>{b.name}</td>
                    <td className="pc-wide">{b.category ?? t("noCategory")}</td>
                    <td className="pc-num">{t("ofTotal", { n: b.points, total })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
      <div className="pc-foot">
        <p>
          <Link href={`/app/grid?leitura=${reading.id}`}>{t("fromGrid", { date: reading.date })}</Link>
          {t("noNewCost")}
        </p>
        {others?.kind === "offer" ? (
          <div className="pc-more">
            <EnginePanel quiet motor="categorias-palavra" params={others.params} custo={others.cost} saldo={others.balance} rodando={others.running} texts={others.texts} />
          </div>
        ) : null}
      </div>
      {others?.kind === "ready" ? <WithAdditional others={others} adds={adds} /> : null}
    </>
  );
}

function Sentence({ comparison: { own, total, verdict } }: { comparison: Comparison }) {
  const t = useTranslations("app.profileCategories");
  if (verdict.kind === "empty") return t("say.empty", { total });
  const position = own ? t.rich("say.position", { own, total, ...bold }) : t("say.absent", { total });
  if (verdict.kind === "all" || verdict.kind === "ahead") {
    return (
      <>
        {position} {t(`say.${verdict.kind}`)}
      </>
    );
  }
  const about = { leader: verdict.leader, n: verdict.leaderPoints, category: "category" in verdict ? verdict.category : "" };
  return (
    <>
      {position} {t.rich(`say.${verdict.kind}`, { ...about, ...bold })}
    </>
  );
}

function InProfile({ category, state, suggested, adds }: { category: string; state: RowState; suggested: boolean; adds: Add }) {
  const t = useTranslations("app.profileCategories");
  if (suggested && adds.allowed) {
    const reading = adds.adding === category;
    return (
      <button type="button" className="oml-btn oml-sm" disabled={adds.pending} aria-busy={reading} aria-label={reading ? undefined : t("addName", { name: category })} onClick={() => adds.add(category)} data-categories-add="">
        {reading ? t("loading") : t("add")}
      </button>
    );
  }
  return (
    <span className="pc-state" data-state={state}>
      {t(`state.${state}`)}
    </span>
  );
}

function WithAdditional({ others, adds }: { others: Extract<Others, { kind: "ready" }>; adds: Add }) {
  const t = useTranslations("app.profileCategories");
  const engine = useTranslations("app.motores");
  return (
    <div className="pc-others" data-categories="others">
      <h4 className="oml-h3">{t("othersTitle")}</h4>
      {others.rows.length ? (
        <>
          <p className="oml-s">{t("othersLede", { total: others.total })}</p>
          <div className="oml-t-scroll">
            <table className="oml-t pc-table">
              <thead>
                <tr>
                  <th scope="col">{t("colAny")}</th>
                  <th scope="col" className="oml-t-num">
                    {t("colBusinesses")}
                  </th>
                  <th scope="col">{t("colProfile")}</th>
                </tr>
              </thead>
              <tbody>
                {others.rows.map((row) => (
                  <tr key={row.category} data-state={row.state}>
                    <td>{row.category}</td>
                    <td className="oml-t-num">{t("ofTotal", { n: row.businesses, total: others.total })}</td>
                    <td>
                      <InProfile category={row.category} state={row.state} suggested={row.suggested} adds={adds} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="oml-s">{t("othersEmpty")}</p>
      )}
      <SavedAt modelo={engine.raw("saved") as string} criadaEm={others.savedAt} ate={others.until} />
    </div>
  );
}
