import type { CSSProperties } from "react";

import { BUSINESS_PARAM } from "@/features/businesses/address";
import Link from "@/ui/app/link";

import { standingAmong, type Rival } from "./pulse";
import type { RivalRow } from "./reading";
import type { PostTexts } from "./texts";

type OwnRow = { name: string; recent: number; last: string | null } | null;
type RivalsProps = { own: OwnRow; rivals: RivalRow[]; current: string | null; businessId: string; invalidLink: boolean; day: (day: string) => string; t: PostTexts };

const analysisHref = (params: Record<string, string>) => `/app/posts/analyze?${new URLSearchParams(params)}`;

function ReadRow({ name, read, max, own, day, t }: { name: React.ReactNode; read: Rival; max: number; own: boolean; day: RivalsProps["day"]; t: PostTexts }) {
  return (
    <>
      <span className="pa-rival-name">
        {name}
        <span className="oml-s">{read.last ? t("lastPost", { date: day(read.last) }) : t("neverPosted")}</span>
      </span>
      <span className="pa-rival-bar" data-own={own ? "" : undefined} aria-hidden="true">
        <i style={{ "--part": max ? read.recent / max : 0 } as CSSProperties} />
      </span>
      <span className="pa-rival-count">
        <span aria-hidden="true">{read.recent}</span>
        <span className="cx-only-reader">{t("postsCount", { n: read.recent })}</span>
      </span>
    </>
  );
}

export function RivalsCard({ own, rivals, current, businessId, invalidLink, day, t }: RivalsProps) {
  const read = rivals.filter((row): row is RivalRow & { read: Rival } => row.read !== null).sort((a, b) => b.read.recent - a.read.recent);
  const unread = rivals.filter((row) => !row.read);
  const max = Math.max(own?.recent ?? 0, ...read.map((row) => row.read.recent));
  const standing = own ? standingAmong(own.recent, read.map((row) => row.read)) : null;
  return (
    <section className="oml-card" aria-labelledby="pa-rivals">
      <div className="pa-title">
        <h2 className="oml-h2" id="pa-rivals">
          {t("rivalsTitle")}
        </h2>
        <p className="oml-s">{standing ? `${t(`standing.${standing}`, { n: read.length })} ${t("rivalsPeriod")}` : rivals.length ? t("rivalsLede") : t("rivalsNone")}</p>
      </div>
      {rivals.length ? (
        <ul className="pa-rivals">
          {own ? (
            <li data-own="">
              <ReadRow name={<strong>{t("you", { name: own.name })}</strong>} read={own} max={max} own day={day} t={t} />
            </li>
          ) : null}
          {read.map((row) => (
            <li key={row.key}>
              <ReadRow
                name={
                  <Link className="pa-link" href={analysisHref(row.params)} aria-current={row.key === current ? "page" : undefined}>
                    {row.name}
                  </Link>
                }
                read={row.read}
                max={max}
                own={false}
                day={day}
                t={t}
              />
            </li>
          ))}
          {unread.map((row) => (
            <li key={row.key} data-unread="">
              <span className="pa-rival-name">{row.name}</span>
              <Link className="oml-btn2 oml-sm" href={analysisHref(row.params)} aria-label={t("readRivalOf", { name: row.name })}>
                {t("readRival")}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Link className="oml-btn2 pa-find" href="/app/competitors">
          {t("findRivals")}
        </Link>
      )}
      <LinkForm businessId={businessId} invalid={invalidLink} t={t} />
    </section>
  );
}

function LinkForm({ businessId, invalid, t }: { businessId: string; invalid: boolean; t: PostTexts }) {
  return (
    <details className="oml-fold oml-fold-line" open={invalid}>
      <summary>{t("linkTitle")}</summary>
      <form method="get" className="pa-link-form">
        <label className="oml-lb">
          <span>{t("linkLabel")}</span>
          <input className="oml-in" name="link" type="url" required maxLength={2000} placeholder="https://www.google.com/maps/place/…" aria-describedby="pa-link-hint" aria-invalid={invalid || undefined} />
        </label>
        <button type="submit" className="oml-btn2">
          {t("linkOpen")}
        </button>
        <span id="pa-link-hint" className={invalid ? "oml-hint oml-bad" : "oml-hint"}>
          {t(invalid ? "linkInvalid" : "linkHint")}
        </span>
        <input type="hidden" name={BUSINESS_PARAM} value={businessId} />
      </form>
    </details>
  );
}
