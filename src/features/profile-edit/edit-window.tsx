"use client";

import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Window } from "@/features/profile/google-listing-window";

import type { DiffLine, LoadedFields } from "./actions";
import { FIELD_ATTR } from "./model";
import type { Form } from "./profile-form";
import type { ProfileEdit } from "./use-profile-edit";

export type FieldsProps = { form: Form; loaded: LoadedFields; term: string; change: (form: Form) => void };

export function EditNotice({ edit }: { edit: ProfileEdit }) {
  const { phase } = edit;
  if (phase.kind !== "idle" || !phase.notice) return null;
  return (
    <p className="oml-notice" data-tone={phase.tone} role="status">
      {phase.notice}
    </p>
  );
}

export function EditWindow({ edit, title, businessName, children }: { edit: ProfileEdit; title: string; businessName: string; children: (props: FieldsProps) => ReactNode }) {
  const t = useTranslations("app.profileEdit");
  const { phase, pending, close } = edit;
  if (phase.kind === "idle") return null;
  if (phase.kind === "review") {
    return (
      <Window close={close}>
        <ChangeReview businessName={businessName} diffs={phase.diffs} reverification={phase.reverification} error={phase.error} pending={pending} send={() => edit.send(phase)} back={() => edit.back(phase)} />
      </Window>
    );
  }
  const { loaded } = phase;
  return (
    <Window close={close}>
      <form
        className="oml-col fg-board"
        data-profile-edit-form=""
        onSubmit={(e) => {
          e.preventDefault();
          edit.review(phase);
        }}
      >
        <h3 className="oml-h2" id="ficha-google-janela">
          {title}
        </h3>
        <p className="oml-s">{t("formHint")}</p>
        {loaded.pending.length ? <p className="oml-notice" data-tone="warn">{t("pendingOnGoogle", { fields: loaded.pending.map((f) => t(`field.${f}`)).join(", ") })}</p> : null}
        {phase.note ? (
          <p className="oml-notice" role="status">
            {phase.note}
          </p>
        ) : null}
        {children({ form: phase.form, loaded, term: phase.term ?? "", change: (form) => edit.change(phase, form) })}
        {phase.error ? (
          <p className="oml-p oml-bad" role="alert">
            {phase.error}
          </p>
        ) : null}
        <div className="oml-row">
          <button type="submit" className="oml-btn" disabled={pending} aria-busy={pending} data-profile-edit-review-button="">
            {pending ? t("checking") : t("review")}
          </button>
          <button type="button" className="oml-btn2" disabled={pending} onClick={close}>
            {t("cancel")}
          </button>
        </div>
      </form>
    </Window>
  );
}

type ReviewProps = { businessName: string; diffs: DiffLine[]; reverification: boolean; error?: string; pending: boolean; send: () => void; back: () => void };

export function ChangeReview({ businessName, diffs, reverification, error, pending, send, back }: ReviewProps) {
  const t = useTranslations("app.profileEdit");
  return (
    <section className="oml-col fg-board" data-profile-edit-review="">
      <h3 className="oml-h2" id="ficha-google-janela">
        {t("confirmTitle", { name: businessName })}
      </h3>
      <p className="oml-s">{t("confirmText")}</p>
      {reverification ? (
        <p className="oml-notice" data-tone="warn" data-profile-edit-warning="name">
          {t("reverify")}
        </p>
      ) : null}
      {diffs.map((d) => (
        <div key={d.field} className="oml-col fg-field" data-field={FIELD_ATTR[d.field]}>
          <h4 className="oml-h3">{t(`field.${d.field}`)}</h4>
          <div className="oml-g2 fg-compare">
            <div className="oml-col fg-side">
              <p className="oml-k">{t("before")}</p>
              <Lines lines={d.before} empty={t("empty")} />
            </div>
            <div className="oml-col fg-side fg-side--new">
              <p className="oml-k">{t("after")}</p>
              <Lines lines={d.after} empty={t("empty")} />
            </div>
          </div>
        </div>
      ))}
      {error ? (
        <p className="oml-p oml-bad" role="alert">
          {error}
        </p>
      ) : null}
      <div className="oml-row">
        <button type="button" className="oml-btn" disabled={pending} aria-busy={pending} onClick={send} data-profile-edit-send="">
          {pending ? t("sending") : t("send")}
        </button>
        <button type="button" className="oml-btn2" disabled={pending} onClick={back}>
          {t("back")}
        </button>
      </div>
    </section>
  );
}

function Lines({ lines, empty }: { lines: string[]; empty: string }) {
  if (!lines.length) return <p className="oml-s">{empty}</p>;
  return (
    <ul className="profile-chips">
      {lines.map((line, i) => (
        <li key={`${i}-${line}`} className="oml-chip profile-chip">
          {line}
        </li>
      ))}
    </ul>
  );
}
