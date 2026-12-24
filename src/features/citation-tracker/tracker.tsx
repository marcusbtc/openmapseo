"use client";

import { ArrowUpRight, ChevronDown } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";

import { Monogram } from "@/features/citations/monogram";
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

const RECHECK_ATTR: Record<Recheck["result"], string> = { consistent: "ok", divergent: "bad", incomplete: "warn", not_found: "bad", unreadable: "warn" };

function useErrorText() {
  const t = useTranslations("app.citationTracker");
  return (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.failed"));
}

const GROUPS = ["needs_fix", "todo", "submitted", "live"] as const satisfies readonly ListingStatus[];

const statusId = (directory: string) => `status-${directory}`;

function revealStatus(directory: string) {
  const select = document.getElementById(statusId(directory));
  const closed = select?.closest("details:not([open])")?.querySelector("summary");
  (closed ?? select)?.focus({ preventScroll: true });
}

export function TrackerRows({ profileId, rows, canEdit }: { profileId: string; rows: RowView[]; canEdit: boolean }) {
  const t = useTranslations("app.citationTracker");
  const [moved, setMoved] = useState<{ id: string; status: ListingStatus } | null>(null);
  const row = moved ? rows.find((r) => r.id === moved.id && r.status === moved.status) : undefined;
  const settled = row?.id ?? null;

  useEffect(() => {
    if (settled) revealStatus(settled);
  }, [settled]);

  return (
    <div className="ct-groups" data-citation-tracker="">
      <p className="oml-s oml-ok" role="status">
        {row ? t("moved", { name: row.name, status: t(`status.${row.status}`) }) : null}
      </p>
      {GROUPS.map((status) => {
        const here = rows.filter((r) => r.status === status);
        if (!here.length) return null;
        const list = (
          <ul className="ct-list">
            {here.map((r) => (
              <TrackerRow key={r.id} profileId={profileId} row={r} canEdit={canEdit} onMoved={(next) => setMoved({ id: r.id, status: next })} />
            ))}
          </ul>
        );
        const title = (
          <>
            {t(`legend.${status}`)} <span className="ct-count">{here.length}</span>
          </>
        );
        return status === "live" ? (
          <details key={status} className="oml-fold oml-fold-line">
            <summary>{title}</summary>
            {list}
          </details>
        ) : (
          <section key={status} aria-labelledby={`ct-group-${status}`}>
            <h3 className="ct-group-title" id={`ct-group-${status}`} data-status={status}>
              {title}
            </h3>
            {list}
          </section>
        );
      })}
    </div>
  );
}

function RowNote({ row }: { row: RowView }) {
  const t = useTranslations("app.citationTracker");
  const locale = useLocale();
  if (row.recheck) {
    const date = dateFormatter(locale, { dateStyle: "medium" }).format(new Date(row.recheck.at));
    return (
      <p className="oml-s ct-recheck" data-tone={RECHECK_ATTR[row.recheck.result]}>
        {t(`recheck.${row.recheck.result}`)} · {t("checkedOn", { date })}
      </p>
    );
  }
  if (row.notes) return <p className="oml-s ct-note">{row.notes}</p>;
  if (row.napCheck) return <p className="oml-s">{t("foundByCheck", { state: t(`napState.${row.napCheck.state}`) })}</p>;
  return row.custom ? <p className="oml-s">{t("custom")}</p> : null;
}

function TrackerRow({ profileId, row, canEdit, onMoved }: { profileId: string; row: RowView; canEdit: boolean; onMoved: (status: ListingStatus) => void }) {
  const t = useTranslations("app.citationTracker");
  const router = useRouter();
  const id = useId();
  const errorText = useErrorText();
  const [status, setStatus] = useState<ListingStatus>(row.status);
  const [url, setUrl] = useState(row.listingUrl ?? "");
  const [notes, setNotes] = useState(row.notes);
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [pending, begin] = useTransition();
  const listing = row.listingUrl ?? row.napCheck?.url ?? null;

  const save = (input: { status?: ListingStatus; listingUrl?: string | null; notes?: string }) =>
    begin(async () => {
      setMessage(null);
      const r = await updateListingAction(profileId, row.id, input).catch(() => ({ ok: false as const, code: "failed" }));
      if (!r.ok) {
        setStatus(row.status);
        return setMessage({ tone: "bad", text: errorText(r.code) });
      }
      if (input.status) onMoved(input.status);
      else setMessage({ tone: "ok", text: t("saved") });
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

  return (
    <li className="ct-row">
      <div className="ct-head">
        <Monogram name={row.name} />
        <div className="ct-name">
          <span className="oml-h3">{row.name}</span>
          <RowNote row={row} />
        </div>
        <div className="ct-actions">
          <a className="oml-btn2 oml-sm" href={listing ?? row.signupUrl} target="_blank" rel="noopener noreferrer nofollow" aria-label={t(listing ? "openListingOf" : "addListingFor", { name: row.name })}>
            {t(listing ? "openListing" : "addListing")}
            <ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
          </a>
          <select
            id={statusId(row.id)}
            className="oml-in oml-in-s ct-status"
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
          <button type="button" className="oml-btn3 oml-sm ct-more" aria-expanded={open} aria-controls={`${id}-form`} aria-label={t("detailsFor", { name: row.name })} title={t("detailsFor", { name: row.name })} onClick={() => setOpen(!open)}>
            <ChevronDown size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
      </div>
      {message ? (
        <p className={message.tone === "ok" ? "oml-s oml-ok" : "oml-s oml-bad"} role="status">
          {message.text}
        </p>
      ) : null}
      <form
        id={`${id}-form`}
        className="oml-col ct-form"
        hidden={!open}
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
