"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { createProposalAction } from "./actions";
import { INCLUDES_MAX, OFFER_LIMITS } from "./model";

export type SourceOption = { value: string; label: string };

export function ProposalForm({ sources, initialSource, language, canEdit, hideItems }: { sources: { profiles: SourceOption[]; preAnalyses: SourceOption[] }; initialSource: string; language: string; canEdit: boolean; hideItems: boolean }) {
  const t = useTranslations("app.proposals");
  const router = useRouter();
  const id = useId();
  const [pending, begin] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ pdf: string | null; page: string | null; name: string } | null>(null);
  const hasSource = sources.profiles.length + sources.preAnalyses.length > 0;

  const submit = (form: HTMLFormElement) =>
    begin(async () => {
      const data = Object.fromEntries(new FormData(form).entries());
      const done = await createProposalAction(data).catch(() => ({ ok: false as const, code: "no_source" as const }));
      if (!done.ok) return setError(t.has(`errors.${done.code}`) ? t(`errors.${done.code}`) : t("errors.no_source"));
      setError(null);
      setMade({ pdf: done.proposal.pdfPath, page: done.proposal.pagePath, name: done.proposal.prospectName });
      router.refresh();
    });

  if (!canEdit) return <p className="oml-s">{t("ownerOnly")}</p>;
  if (!hasSource) return <p className="oml-s">{t("noSource")}</p>;

  return (
    <form
      className="oml-col pp-form"
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
      data-proposal-form=""
    >
      <div className="oml-g2 pp-grid">
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("source")}</span>
          <select className="oml-in" name="source" defaultValue={initialSource} data-proposal-field="source">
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
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("prospectName")}</span>
          <input className="oml-in" name="prospectName" maxLength={OFFER_LIMITS.prospectName} autoComplete="off" aria-describedby={`${id}-prospect`} />
          <span className="oml-hint" id={`${id}-prospect`}>
            {t("prospectHint")}
          </span>
        </label>
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("language")}</span>
          <select className="oml-in" name="language" defaultValue={language}>
            <option value="en">{t("languages.en")}</option>
            <option value="pt-BR">{t("languages.pt-BR")}</option>
            <option value="es">{t("languages.es")}</option>
          </select>
        </label>
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("planName")}</span>
          <input className="oml-in" name="planName" maxLength={OFFER_LIMITS.planName} autoComplete="off" placeholder={t("planNamePlaceholder")} />
        </label>
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("price")}</span>
          <input className="oml-in" name="price" maxLength={OFFER_LIMITS.price} autoComplete="off" placeholder={t("pricePlaceholder")} />
        </label>
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("period")}</span>
          <input className="oml-in" name="period" maxLength={OFFER_LIMITS.period} autoComplete="off" placeholder={t("periodPlaceholder")} />
        </label>
      </div>
      <label className="oml-col fg-field">
        <span className="oml-lb">{t("includes")}</span>
        <textarea className="oml-in pp-area" name="includes" rows={4} placeholder={t("includesPlaceholder")} aria-describedby={`${id}-includes`} />
        <span className="oml-hint" id={`${id}-includes`}>
          {t("includesHint", { n: INCLUDES_MAX })}
        </span>
      </label>
      <div className="oml-g2 pp-grid">
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("notes")}</span>
          <textarea className="oml-in pp-area" name="notes" rows={3} maxLength={OFFER_LIMITS.notes} />
        </label>
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("validUntil")}</span>
          <input className="oml-in" name="validUntil" maxLength={OFFER_LIMITS.validUntil} autoComplete="off" placeholder={t("validUntilPlaceholder")} />
        </label>
      </div>
      <label className="oml-tile oml-choice oml-choice-row">
        <input type="checkbox" name="hideItems" defaultChecked={hideItems} />
        <span className="oml-col">
          <span className="oml-lb">{t("hideItems")}</span>
          <span className="oml-hint">{t("hideItemsHint")}</span>
        </span>
      </label>
      {error ? (
        <p className="oml-p oml-bad" role="alert">
          {error}
        </p>
      ) : null}
      {made ? (
        <p className="oml-notice" data-tone="ok" role="status">
          {t("created", { name: made.name })}{" "}
          {made.pdf ? (
            <a href={made.pdf} target="_blank" rel="noopener noreferrer">
              {t("openPdf")}
            </a>
          ) : null}
        </p>
      ) : null}
      <div className="oml-row">
        <button type="submit" className="oml-btn" disabled={pending} aria-busy={pending} data-proposal-create="">
          {pending ? t("creating") : t("create")}
        </button>
      </div>
    </form>
  );
}
