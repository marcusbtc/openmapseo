"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";

import { Window } from "@/features/profile/google-listing-editor";
import type { GoogleCategory } from "@/platform/google-business/location-fields-api";

import { loadProfileFieldsAction, previewProfileFieldsAction, saveProfileFieldsAction, searchProfileCategoriesAction, type DiffLine, type LoadedFields } from "./actions";
import { ADDITIONAL_CATEGORIES_MAX, FIELD_ATTR, TITLE_MAX, type CategoryRef, type EditableField } from "./model";

type Form = { title: string; phone: string; website: string; primary: CategoryRef | null; additional: CategoryRef[] };

type Phase =
  | { kind: "idle"; notice?: string; tone?: "ok" | "warn" }
  | { kind: "editing"; loaded: LoadedFields; form: Form; error?: string }
  | { kind: "review"; loaded: LoadedFields; form: Form; diffs: DiffLine[]; reverification: boolean; error?: string };

function inputOf(form: Form, loaded: LoadedFields) {
  const sameCategories = form.primary?.name === loaded.primary?.name && form.additional.map((c) => c.name).join("|") === loaded.additional.map((c) => c.name).join("|");
  return {
    title: form.title,
    phone: form.phone,
    website: form.website,
    ...(sameCategories || !form.primary ? {} : { primaryCategory: form.primary, additionalCategories: form.additional }),
  };
}

const label = (c: CategoryRef) => c.displayName ?? c.name.replace(/^categories\/gcid:/, "").replace(/_/g, " ");

export function ProfileFieldsEditor({ profileId, canEdit }: { profileId: string; canEdit: boolean }) {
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

export function ChangeReview({ diffs, reverification, error, pending, send, back }: { diffs: DiffLine[]; reverification: boolean; error?: string; pending: boolean; send: () => void; back: () => void }) {
  const t = useTranslations("app.profileEdit");
  return (
    <section className="oml-col fg-board" data-profile-edit-review="">
      <h3 className="oml-h2" id="ficha-google-janela">
        {t("confirmTitle")}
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
  const [term, setTerm] = useState("");
  const [found, setFound] = useState<GoogleCategory[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const nameChanged = form.title.trim() !== loaded.title.trim();
  const chosen = new Set([form.primary?.name, ...form.additional.map((c) => c.name)]);

  useEffect(() => {
    const wanted = term.trim();
    if (wanted.length < 2) return;
    const timer = setTimeout(() => {
      startSearch(async () => {
        const r = await searchProfileCategoriesAction(profileId, wanted, loaded.regionCode, locale).catch(() => ({ ok: false as const, code: "indisponivel" }));
        if (!r.ok) {
          setSearchError(t.has(`errors.${r.code}`) ? t(`errors.${r.code}`) : t("errors.indisponivel"));
          setFound(null);
          return;
        }
        setSearchError(null);
        setFound(r.categories);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [term, profileId, loaded.regionCode, locale, t]);

  const pick = (c: GoogleCategory, asPrimary: boolean) => {
    const ref = { name: c.name, displayName: c.displayName };
    if (asPrimary) {
      const old = form.primary;
      const rest = form.additional.filter((x) => x.name !== c.name);
      change({ ...form, primary: ref, additional: old && old.name !== c.name && rest.length < ADDITIONAL_CATEGORIES_MAX ? [...rest, old] : rest });
    } else if (form.additional.length < ADDITIONAL_CATEGORIES_MAX) {
      change({ ...form, additional: [...form.additional, ref] });
    }
    setTerm("");
    setFound(null);
  };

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

      <fieldset className="oml-col fg-field pe-fieldset">
        <legend className="oml-lb">{t("categories")}</legend>
        <p className="oml-k">{t("primaryCategory")}</p>
        {form.primary ? (
          <ul className="profile-chips">
            <li className="oml-chip profile-chip" data-tone="ok">
              {label(form.primary)}
            </li>
          </ul>
        ) : (
          <p className="oml-s">{t("empty")}</p>
        )}
        <p className="oml-k">{t("additionalCategories")}</p>
        {form.additional.length ? (
          <ul className="profile-chips">
            {form.additional.map((c) => (
              <li key={c.name} className="oml-chip profile-chip">
                {label(c)}
                <button type="button" className="oml-btn3 oml-sm" aria-label={t("removeCategory", { name: label(c) })} onClick={() => change({ ...form, additional: form.additional.filter((x) => x.name !== c.name) })}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="oml-s">{t("empty")}</p>
        )}
        <label className="oml-col fg-field">
          <span className="oml-lb">{t("categorySearch")}</span>
          <input className="oml-in" type="search" value={term} onChange={(e) => setTerm(e.target.value)} aria-describedby={`${id}-cat`} autoComplete="off" data-profile-edit-field="category-search" />
          <span className="oml-hint" id={`${id}-cat`} aria-live="polite">
            {searching ? t("categorySearching") : searchError ? searchError : found && !found.length ? t("categoryNone") : t("categorySearchHint")}
          </span>
        </label>
        {found && found.length ? (
          <ul className="oml-col pe-results" data-profile-edit-results="">
            {found.map((c) => (
              <li key={c.name} className="oml-row oml-sp pe-result">
                <span>{c.displayName}</span>
                <span className="oml-row">
                  <button type="button" className="oml-btn3 oml-sm" disabled={form.primary?.name === c.name} onClick={() => pick(c, true)}>
                    {t("setPrimary")}
                  </button>
                  <button type="button" className="oml-btn3 oml-sm" disabled={chosen.has(c.name) || form.additional.length >= ADDITIONAL_CATEGORIES_MAX} onClick={() => pick(c, false)}>
                    {t("addCategory")}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </fieldset>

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
