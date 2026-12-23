"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { Window } from "@/features/profile/google-listing-window";

import { loadProfileFieldsAction, previewProfileFieldsAction, saveProfileFieldsAction, type DiffLine, type LoadedFields } from "./actions";
import { CategoryPicker } from "./category-picker";
import { FIELD_ATTR, TITLE_MAX, type EditableField } from "./model";
import { inputOf, type Form } from "./profile-form";

type Phase =
  | { kind: "idle"; notice?: string; tone?: "ok" | "warn" }
  | { kind: "editing"; loaded: LoadedFields; form: Form; error?: string }
  | { kind: "review"; loaded: LoadedFields; form: Form; diffs: DiffLine[]; reverification: boolean; error?: string };

export function ProfileFieldsEditor({ profileId, businessName, canEdit }: { profileId: string; businessName: string; canEdit: boolean }) {
  const t = useTranslations("app.profileEdit");
  const locale = useLocale();
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [pending, begin] = useTransition();
  const errorOf = (code: string, detail?: string | null) => (code === "recusado" && detail ? t("errors.refusedBy", { detail }) : t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.indisponivel"));
  const fieldName = (f: EditableField) => t(`field.${f}`);

  const open = () =>
    begin(async () => {
      const loaded = await loadProfileFieldsAction(profileId).catch(() => ({ ok: false as const, code: "indisponivel" }));
      if (!loaded.ok) return setPhase({ kind: "idle", notice: errorOf(loaded.code), tone: "warn" });
      setPhase({ kind: "editing", loaded, form: { title: loaded.title, phone: loaded.phone, website: loaded.website, primary: loaded.primary, additional: loaded.additional } });
    });

  const review = (p: Extract<Phase, { kind: "editing" }>) =>
    begin(async () => {
      const r = await previewProfileFieldsAction(profileId, inputOf(p.form, p.loaded)).catch(() => ({ ok: false as const, code: "indisponivel", detail: null }));
      if (!r.ok) return setPhase({ ...p, error: errorOf(r.code, r.detail) });
      setPhase({ kind: "review", loaded: p.loaded, form: p.form, diffs: r.diffs, reverification: r.reverification });
    });

  const send = (p: Extract<Phase, { kind: "review" }>) =>
    begin(async () => {
      const r = await saveProfileFieldsAction(profileId, inputOf(p.form, p.loaded)).catch(() => ({ ok: false as const, code: "indisponivel", detail: null, written: [] as EditableField[] }));
      if (!r.ok) {
        const saved = r.written?.length ? ` ${t("partial", { fields: r.written.map(fieldName).join(", ") })}` : "";
        if (r.written?.length) router.refresh();
        return setPhase({ ...p, error: `${errorOf(r.code, r.detail)}${saved}` });
      }
      setPhase({ kind: "idle", notice: [t("saved", { n: r.written.length }), r.protectionUpdated ? t("savedProtected") : ""].filter(Boolean).join(" "), tone: "ok" });
      router.refresh();
    });

  const close = () => {
    if (!pending) setPhase({ kind: "idle" });
  };

  return (
    <section className="oml-card fg-card" aria-labelledby="profile-edit-title" data-profile="fields-edit">
      <div className="oml-row oml-sp">
        <div className="oml-col fg-head">
          <h2 className="oml-h2" id="profile-edit-title">
            {t("title")}
          </h2>
          <p className="oml-s">{t("lede")}</p>
        </div>
        {canEdit ? (
          <button type="button" className="oml-btn2 oml-sm" onClick={open} disabled={pending} aria-busy={pending && phase.kind === "idle"} data-profile-edit-open="">
            {pending && phase.kind === "idle" ? t("loading") : t("edit")}
          </button>
        ) : null}
      </div>
      {!canEdit ? <p className="oml-s">{t("ownerOnly")}</p> : null}
      {phase.kind === "idle" && phase.notice ? (
        <p className="oml-notice" data-tone={phase.tone} role="status">
          {phase.notice}
        </p>
      ) : null}
      {phase.kind === "editing" ? (
        <Window close={close}>
          <FieldsForm phase={phase} pending={pending} locale={locale} profileId={profileId} change={(form) => setPhase({ ...phase, form, error: undefined })} submit={() => review(phase)} close={close} />
        </Window>
      ) : null}
      {phase.kind === "review" ? (
        <Window close={close}>
          <ChangeReview
            businessName={businessName}
            diffs={phase.diffs}
            reverification={phase.reverification}
            error={phase.error}
            pending={pending}
            send={() => send(phase)}
            back={() => setPhase({ kind: "editing", loaded: phase.loaded, form: phase.form })}
          />
        </Window>
      ) : null}
    </section>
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

function FieldsForm({
  phase,
  pending,
  locale,
  profileId,
  change,
  submit,
  close,
}: {
  phase: Extract<Phase, { kind: "editing" }>;
  pending: boolean;
  locale: string;
  profileId: string;
  change: (form: Form) => void;
  submit: () => void;
  close: () => void;
}) {
  const t = useTranslations("app.profileEdit");
  const id = useId();
  const { form, loaded } = phase;
  const nameChanged = form.title.trim() !== loaded.title.trim();

  return (
    <form
      className="oml-col fg-board"
      data-profile-edit-form=""
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3 className="oml-h2" id="ficha-google-janela">
        {t("formTitle")}
      </h3>
      <p className="oml-s">{t("formHint")}</p>
      {loaded.pending.length ? <p className="oml-notice" data-tone="warn">{t("pendingOnGoogle", { fields: loaded.pending.map((f) => t(`field.${f}`)).join(", ") })}</p> : null}

      <label className="oml-col fg-field">
        <span className="oml-lb">{t("name")}</span>
        <input className="oml-in" value={form.title} maxLength={TITLE_MAX} required onChange={(e) => change({ ...form, title: e.target.value })} aria-describedby={`${id}-name`} data-profile-edit-field="title" />
        <span className={nameChanged ? "oml-hint oml-warn" : "oml-hint"} id={`${id}-name`} data-profile-edit-warning={nameChanged ? "name" : undefined}>
          {t("nameWarning")}
        </span>
      </label>

      <label className="oml-col fg-field">
        <span className="oml-lb">{t("phone")}</span>
        <input className="oml-in" type="tel" value={form.phone} maxLength={40} onChange={(e) => change({ ...form, phone: e.target.value })} aria-describedby={`${id}-phone`} autoComplete="off" data-profile-edit-field="phone" />
        <span className="oml-hint" id={`${id}-phone`}>
          {t("phoneHint")}
        </span>
      </label>

      <label className="oml-col fg-field">
        <span className="oml-lb">{t("website")}</span>
        <input className="oml-in" type="text" inputMode="url" value={form.website} maxLength={2000} onChange={(e) => change({ ...form, website: e.target.value })} autoComplete="off" spellCheck={false} data-profile-edit-field="website" />
      </label>

      <CategoryPicker id={id} form={form} loaded={loaded} locale={locale} profileId={profileId} change={change} />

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
  );
}
