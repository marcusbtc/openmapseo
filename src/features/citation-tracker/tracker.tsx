"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";

import { dateFormatter } from "@/platform/i18n/dates";

import { addDirectoryAction, recheckListingAction, removeDirectoryAction, updateListingAction } from "./actions";
import { CUSTOM_NAME_MAX, LISTING_STATUSES, NOTES_MAX, URL_MAX, type ListingStatus } from "./model";
import type { Recheck } from "./store";

export type RowView = {
  id: string;
  name: string;
  signupUrl: string;
  custom: boolean;
  status: ListingStatus;
  listingUrl: string | null;
  notes: string;
  recheck: Recheck | null;
  napCheck: { state: "consistent" | "divergent" | "incomplete"; url: string } | null;
};

const STATUS_ATTR: Record<ListingStatus, string> = { todo: "todo", submitted: "submitted", live: "live", needs_fix: "needs-fix" };
const RECHECK_ATTR: Record<Recheck["result"], string> = { consistent: "ok", divergent: "bad", incomplete: "warn", not_found: "bad", unreadable: "warn" };

function useErrorText() {
  const t = useTranslations("app.citationTracker");
  return (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.failed"));
}

export function TrackerRows({ profileId, rows, canEdit }: { profileId: string; rows: RowView[]; canEdit: boolean }) {
  return (
    <ul className="oml-col ct-list" data-citation-tracker="">
      {rows.map((r) => (
        <TrackerRow key={r.id} profileId={profileId} row={r} canEdit={canEdit} />
      ))}
    </ul>
  );
}

function TrackerRow({ profileId, row, canEdit }: { profileId: string; row: RowView; canEdit: boolean }) {
  const t = useTranslations("app.citationTracker");
  const locale = useLocale();
  const router = useRouter();
  const id = useId();
  const errorText = useErrorText();
  const [status, setStatus] = useState<ListingStatus>(row.status);
  const [url, setUrl] = useState(row.listingUrl ?? "");
  const [notes, setNotes] = useState(row.notes);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [pending, begin] = useTransition();

  const save = (input: { status?: ListingStatus; listingUrl?: string | null; notes?: string }) =>
    begin(async () => {
      setMessage(null);
      const r = await updateListingAction(profileId, row.id, input).catch(() => ({ ok: false as const, code: "failed" }));
      if (!r.ok) {
        setStatus(row.status);
        return setMessage({ tone: "bad", text: errorText(r.code) });
      }
      setMessage({ tone: "ok", text: t("saved") });
      router.refresh();
    });

  const check = () =>
    begin(async () => {
      setMessage(null);
      const r = await recheckListingAction(profileId, row.id).catch(() => ({ ok: false as const, code: "failed" }));
      if (!r.ok) return setMessage({ tone: "bad", text: errorText(r.code) });
      router.refresh();
    });

  const remove = () => {
    if (!window.confirm(t("removeConfirm", { name: row.name }))) return;
    begin(async () => {
      await removeDirectoryAction(profileId, row.id).catch(() => null);
      router.refresh();
    });
  };

  const when = row.recheck ? dateFormatter(locale, { dateStyle: "medium" }).format(new Date(row.recheck.at)) : null;

  return (
    <li className="oml-col ct-row" data-status={STATUS_ATTR[status]}>
      <div className="oml-row oml-sp ct-head">
        <div className="oml-col ct-name">
          <span className="oml-h3">{row.name}</span>
          {row.custom ? <span className="oml-s">{t("custom")}</span> : null}
          {row.napCheck ? (
            <a className="oml-s" href={row.napCheck.url} target="_blank" rel="noopener noreferrer nofollow">
              {t("foundByCheck", { state: t(`napState.${row.napCheck.state}`) })}
            </a>
          ) : null}
        </div>
        <div className="oml-row ct-actions">
          <a className="oml-btn3 oml-sm" href={row.signupUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={t("addListingFor", { name: row.name })}>
            {t("addListing")}
          </a>
          <select
            className="oml-in ct-status"
            value={status}
            disabled={!canEdit || pending}
            aria-label={t("statusFor", { name: row.name })}
            onChange={(e) => {
              const next = e.target.value as ListingStatus;
              setStatus(next);
              save({ status: next });
            }}
            data-citation-status=""
          >
            {LISTING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {row.recheck ? (
        <p className="oml-s ct-recheck" data-tone={RECHECK_ATTR[row.recheck.result]}>
          {t(`recheck.${row.recheck.result}`)} {when ? `· ${t("checkedOn", { date: when })}` : ""}
        </p>
      ) : null}
      {message ? (
        <p className={message.tone === "ok" ? "oml-s oml-ok" : "oml-s oml-bad"} role="status">
          {message.text}
        </p>
      ) : null}
      <details className="oml-fold">
        <summary>{t("details")}</summary>
        <form
          className="oml-col ct-form"
          onSubmit={(e) => {
            e.preventDefault();
            save({ listingUrl: url.trim() || null, notes });
          }}
        >
          <label className="oml-col">
            <span className="oml-lb">{t("listingUrl")}</span>
            <input className="oml-in" type="text" inputMode="url" value={url} maxLength={URL_MAX} disabled={!canEdit} onChange={(e) => setUrl(e.target.value)} aria-describedby={`${id}-url`} autoComplete="off" spellCheck={false} />
            <span className="oml-hint" id={`${id}-url`}>
              {t("listingUrlHint")}
            </span>
          </label>
          <label className="oml-col">
            <span className="oml-lb">{t("notes")}</span>
            <textarea className="oml-in" rows={2} value={notes} maxLength={NOTES_MAX} disabled={!canEdit} onChange={(e) => setNotes(e.target.value)} />
          </label>
          {canEdit ? (
            <div className="oml-row ct-form-actions">
              <button type="submit" className="oml-btn2 oml-sm" disabled={pending} aria-busy={pending}>
                {pending ? t("saving") : t("save")}
              </button>
              <button type="button" className="oml-btn3 oml-sm" onClick={check} disabled={pending || !row.listingUrl}>
                {pending ? t("checking") : t("check")}
              </button>
              {row.custom ? (
                <button type="button" className="oml-btn3 oml-sm" onClick={remove} disabled={pending}>
                  {t("remove")}
                </button>
              ) : null}
            </div>
          ) : null}
        </form>
      </details>
    </li>
  );
}

export function AddDirectory({ profileId }: { profileId: string }) {
  const t = useTranslations("app.citationTracker");
  const router = useRouter();
  const errorText = useErrorText();
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, begin] = useTransition();
  return (
    <form
      className="oml-col ct-add"
      onSubmit={(e) => {
        e.preventDefault();
        begin(async () => {
          setError(null);
          const r = await addDirectoryAction(profileId, { name, url }).catch(() => ({ ok: false as const, code: "failed" }));
          if (!r.ok) return setError(errorText(r.code));
          setName("");
          setUrl("");
          router.refresh();
        });
      }}
    >
      <div className="oml-g2">
        <label className="oml-col">
          <span className="oml-lb">{t("addName")}</span>
          <input className="oml-in" value={name} maxLength={CUSTOM_NAME_MAX} onChange={(e) => setName(e.target.value)} required minLength={2} autoComplete="off" />
        </label>
        <label className="oml-col">
          <span className="oml-lb">{t("addUrl")}</span>
          <input className="oml-in" type="text" inputMode="url" value={url} maxLength={URL_MAX} onChange={(e) => setUrl(e.target.value)} required autoComplete="off" spellCheck={false} />
        </label>
      </div>
      {error ? (
        <p className="oml-s oml-bad" role="alert">
          {error}
        </p>
      ) : null}
      <div>
        <button type="submit" className="oml-btn2 oml-sm" disabled={pending} aria-busy={pending}>
          {t("addButton")}
        </button>
      </div>
    </form>
  );
}
