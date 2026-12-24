"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { ChangeReview } from "@/features/profile-edit/edit-window";
import { previewProfileFieldsAction, saveProfileFieldsAction, type DiffLine } from "@/features/profile-edit/actions";
import { Window } from "@/features/profile/google-listing-window";

import { writeDescriptionAction } from "./actions";
import { DESCRIPTION_MAX, NOTES_MAX, descriptionProblems } from "./model";

type Phase =
  | { kind: "idle"; error?: string }
  | { kind: "options"; options: string[]; chosen: number; text: string; charged: number; error?: string }
  | { kind: "review"; options: string[]; chosen: number; text: string; charged: number; diffs: DiffLine[]; reverification: boolean; error?: string };

const LANGUAGES = ["auto", "en", "pt-BR", "es"] as const;

function newKey(): string {
  return `desc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export type DescriptionWriterProps = { profileId: string; businessName: string; price: number; open: boolean; close: () => void; saved: (notice: string) => void };

export function DescriptionWriter({ profileId, businessName, price, open, close, saved }: DescriptionWriterProps) {
  const t = useTranslations("app.descriptionWriter");
  const te = useTranslations("app.profileEdit");
  const router = useRouter();
  const id = useId();
  const [notes, setNotes] = useState("");
  const [language, setLanguage] = useState<(typeof LANGUAGES)[number]>("auto");
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [pending, begin] = useTransition();
  const errorOf = (code: string, detail?: string | null) =>
    code === "recusado" && detail ? te("errors.refusedBy", { detail }) : t.has(`errors.${code}`) ? t(`errors.${code}`) : te.has(`errors.${code}`) ? te(`errors.${code}`) : t("errors.ai");

  const write = () =>
    begin(async () => {
      const done = await writeDescriptionAction(profileId, notes, language, newKey()).catch(() => ({ ok: false as const, code: "ai" as const }));
      if (!done.ok) return setPhase({ kind: "idle", error: errorOf(done.code) });
      setPhase({ kind: "options", options: done.options, chosen: 0, text: done.options[0] ?? "", charged: done.charged });
    });

  const review = (p: Extract<Phase, { kind: "options" }>) =>
    begin(async () => {
      const r = await previewProfileFieldsAction(profileId, { description: p.text }).catch(() => ({ ok: false as const, code: "indisponivel", detail: null }));
      if (!r.ok) return setPhase({ ...p, error: errorOf(r.code, "detail" in r ? r.detail : null) });
      setPhase({ ...p, kind: "review", diffs: r.diffs, reverification: r.reverification, error: undefined });
    });

  const send = (p: Extract<Phase, { kind: "review" }>) =>
    begin(async () => {
      const r = await saveProfileFieldsAction(profileId, { description: p.text }).catch(() => ({ ok: false as const, code: "indisponivel", detail: null }));
      if (!r.ok) return setPhase({ ...p, error: errorOf(r.code, "detail" in r ? r.detail : null) });
      setPhase({ kind: "idle" });
      saved([t("saved"), r.protectionUpdated ? te("savedProtected") : ""].filter(Boolean).join(" "));
      router.refresh();
    });

  const shut = () => {
    if (!pending) close();
  };

  const problems = phase.kind === "idle" ? [] : descriptionProblems(phase.text, businessName);
  const length = phase.kind === "idle" ? 0 : [...phase.text].length;

  if (!open) return null;
  if (phase.kind === "review") {
    return (
      <Window close={shut}>
        <ChangeReview businessName={businessName} diffs={phase.diffs} reverification={phase.reverification} error={phase.error} pending={pending} send={() => send(phase)} back={() => setPhase({ ...phase, kind: "options", error: undefined })} />
      </Window>
    );
  }

  return (
    <Window close={shut}>
      <section className="oml-col fg-board" aria-labelledby="ficha-google-janela" data-profile="description-writer">
        <h3 className="oml-h2" id="ficha-google-janela">
          {t("title")}
        </h3>
        <p className="oml-s">{t("lede")}</p>
        {phase.kind === "idle" ? (
          <>
            <label className="oml-col fg-field">
              <span className="oml-lb">{t("notes")}</span>
              <textarea className="oml-in dw-notes" value={notes} maxLength={NOTES_MAX} rows={2} onChange={(e) => setNotes(e.target.value)} aria-describedby={`${id}-notes`} data-description-notes="" />
              <span className="oml-hint" id={`${id}-notes`}>
                {t("notesHint")}
              </span>
            </label>
            <label className="oml-col fg-field dw-language">
              <span className="oml-lb">{t("language")}</span>
              <select className="oml-in" value={language} onChange={(e) => setLanguage(e.target.value as (typeof LANGUAGES)[number])} data-description-language="">
                {LANGUAGES.map((code) => (
                  <option key={code} value={code}>
                    {t(`languages.${code}`)}
                  </option>
                ))}
              </select>
            </label>
            {phase.error ? (
              <p className="oml-p oml-bad" role="alert">
                {phase.error}
              </p>
            ) : null}
            <div className="oml-row">
              <button type="button" className="oml-btn" onClick={write} disabled={pending} aria-busy={pending} data-description-write="">
                {pending ? t("writing") : price > 0 ? t("write", { n: price }) : t("writeFree")}
              </button>
              <button type="button" className="oml-btn2" disabled={pending} onClick={shut}>
                {te("cancel")}
              </button>
            </div>
          </>
        ) : (
          <div className="oml-col dw-options" data-description-options="">
            <fieldset className="oml-col pe-fieldset">
              <legend className="oml-lb">{t("pick")}</legend>
              {phase.options.map((option, index) => (
                <label key={index} className="oml-soft dw-option" data-chosen={phase.chosen === index ? "true" : undefined}>
                  <span className="oml-row">
                    <input type="radio" name={`${id}-option`} checked={phase.chosen === index} onChange={() => setPhase({ ...phase, chosen: index, text: option, error: undefined })} />
                    <span className="oml-k">{t("option", { n: index + 1 })}</span>
                  </span>
                  <span className="oml-p dw-text">{option}</span>
                </label>
              ))}
            </fieldset>
            <label className="oml-col fg-field">
              <span className="oml-lb">{t("edit")}</span>
              <textarea className="oml-in dw-edit" rows={6} value={phase.text} onChange={(e) => setPhase({ ...phase, text: e.target.value, error: undefined })} aria-describedby={`${id}-count`} data-description-text="" />
              <span className={length > DESCRIPTION_MAX ? "oml-hint oml-warn" : "oml-hint"} id={`${id}-count`} aria-live="polite">
                {t("count", { n: length, max: DESCRIPTION_MAX })}
              </span>
            </label>
            {problems.length ? (
              <ul className="oml-col dw-problems" role="status">
                {problems.map((problem) => (
                  <li key={problem} className="oml-notice" data-tone="warn">
                    {t(`problems.${problem}`)}
                  </li>
                ))}
              </ul>
            ) : null}
            {phase.error ? (
              <p className="oml-p oml-bad" role="alert">
                {phase.error}
              </p>
            ) : null}
            <div className="oml-row">
              <button type="button" className="oml-btn" disabled={pending || problems.length > 0} aria-busy={pending} onClick={() => review(phase)} data-description-review="">
                {pending ? te("checking") : te("review")}
              </button>
              <button type="button" className="oml-btn2" disabled={pending} onClick={() => setPhase({ kind: "idle" })}>
                {te("back")}
              </button>
            </div>
          </div>
        )}
      </section>
    </Window>
  );
}
