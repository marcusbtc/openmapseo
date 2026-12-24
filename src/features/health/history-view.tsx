import { History } from "lucide-react";
import Link from "@/ui/app/link";

import type { IdItem } from "./health";
import { COMPARE_LIMIT, healthHref, type CheckState, type HealthAddress, type HistoryPage, type ReadingPoint, type StoredReading } from "./history-model";
import { signed, toneOf } from "./change";
import { dateTime } from "./dates";
import type { Translate } from "./types";

export type Address = { business?: string };

export const STATE_WORD: Record<CheckState, string> = { ok: "ok", parcial: "partial", falta: "missing", unknown: "unknown" };
const STATE_ATTR: Record<CheckState, string> = { ok: "ok", parcial: "partial", falta: "missing", unknown: "unknown" };

export function checkNames(ids: readonly IdItem[], t: Translate): string {
  return ids.map((id) => t(`item.${id}`)).join(", ");
}

export function CheckWord({ state, ts }: { state: CheckState; ts: Translate }) {
  return (
    <span className="health-check-state" data-state={STATE_ATTR[state]}>
      {ts(STATE_WORD[state])}
    </span>
  );
}

export function PastReadingNotice({ readAt, latestHref, locale, t }: { readAt: Date; latestHref: string | null; locale: string; t: Translate }) {
  const date = dateTime(readAt, locale);
  return (
    <p className="oml-notice health-past" data-health="past-reading" role="status">
      <span>{latestHref === null ? t("history.latestNotice", { date }) : t("history.pastNotice", { date })}</span>
      {latestHref === null ? null : <Link href={latestHref}>{t("history.openLatest")}</Link>}
    </p>
  );
}

export function StoredShapeNotice({ reading, t }: { reading: StoredReading; t: Translate }) {
  if (reading.unreadable) return <p className="oml-notice" data-health="unreadable">{t("history.unreadable")}</p>;
  if (reading.missing.length === 0) return null;
  return (
    <p className="oml-notice" data-health="older-shape">
      {t("history.olderShape", { checks: checkNames(reading.missing, t) })}
    </p>
  );
}

export function OlderReading({ reading, t, ts, locale, latestHref }: { reading: StoredReading; t: Translate; ts: Translate; locale: string; latestHref: string | null }) {
  const known = (Object.keys(reading.checks) as IdItem[]).filter((id) => reading.checks[id] !== undefined);
  return (
    <div className="health" data-health="older-reading">
      <PastReadingNotice readAt={reading.readAt} latestHref={latestHref} locale={locale} t={t} />
      <StoredShapeNotice reading={reading} t={t} />
      <section className="oml-card" aria-labelledby="saude-antiga-titulo">
        <h2 className="oml-section-title health-section" id="saude-antiga-titulo">
          {t("scoreLabel")}
        </h2>
        <p className="health-score-line">
          <strong>{reading.score}</strong> <span>{t("outOf")}</span>
        </p>
        <p className="oml-s health-support">{t("readAt", { date: dateTime(reading.readAt, locale) })}</p>
        {known.length > 0 ? (
          <>
            <h3 className="oml-section-title health-section">{t("history.savedChecks")}</h3>
            <ul className="health-check-list">
              {known.map((id) => (
                <li key={id}>
                  <span>{t(`item.${id}`)}</span>
                  <CheckWord state={reading.checks[id]!} ts={ts} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    </div>
  );
}

export function RefusedNotice({ message, href, linkText }: { message: string; href: string; linkText: string }) {
  return (
    <section className="oml-empty" data-health="refused" role="alert">
      <p className="oml-p">{message}</p>
      <Link className="oml-btn" href={href}>
        {linkText}
      </Link>
    </section>
  );
}

const ROWS_SHOWN = 5;
const NAMES_SHOWN = 2;

function changeText(row: HistoryPage["rows"][number], t: Translate): string {
  if (row.delta === null) return t("history.first");
  const score = row.delta === 0 ? t("history.sameScore") : t("history.delta", { delta: signed(row.delta) });
  if (row.changed === null) return `${score} · ${t("history.olderFormat")}`;
  const checks = row.changed.length > 0 && row.changed.length <= NAMES_SHOWN ? checkNames(row.changed, t) : t("history.changed", { n: row.changed.length });
  return `${score} · ${checks}`;
}

function Pager({ history, here, t }: { history: HistoryPage; here: HealthAddress; t: Translate }) {
  if (history.pages < 2) return null;
  return (
    <nav className="health-pager" aria-label={t("history.pagesLabel")}>
      {history.page > 1 ? <Link href={healthHref({ ...here, page: history.page - 1 })}>{t("history.newer")}</Link> : <span />}
      <span className="oml-s">{t("history.pageOf", { page: history.page, pages: history.pages })}</span>
      {history.page < history.pages ? <Link href={healthHref({ ...here, page: history.page + 1 })}>{t("history.older")}</Link> : <span />}
    </nav>
  );
}

function CompareForm({ options, address, from, to, t, locale }: { options: readonly ReadingPoint[]; address: Address; from?: string; to?: string; t: Translate; locale: string }) {
  const pick = (selected: string | undefined, fallback: number) => selected ?? options[Math.min(fallback, options.length - 1)]?.id;
  const choices = options.map((o) => (
    <option key={o.id} value={o.id}>
      {t("history.option", { date: dateTime(o.readAt, locale), score: o.score })}
    </option>
  ));
  return (
    <form className="health-compare-form" action="/app/health" method="get" data-health="compare-form">
      {address.business ? <input type="hidden" name="business" value={address.business} /> : null}
      <label>
        <span>{t("history.compareFrom")}</span>
        <select className="oml-in" name="from" defaultValue={pick(from, 1)}>
          {choices}
        </select>
      </label>
      <label>
        <span>{t("history.compareTo")}</span>
        <select className="oml-in" name="to" defaultValue={pick(to, 0)}>
          {choices}
        </select>
      </label>
      <button className="oml-btn2" type="submit">
        {t("history.compareButton")}
      </button>
      {options.length >= COMPARE_LIMIT ? <p className="oml-s health-support">{t("history.compareLimit", { n: COMPARE_LIMIT })}</p> : null}
    </form>
  );
}

export function ReadingHistory({
  history,
  options,
  address,
  openId,
  latestId,
  shownId = latestId,
  compare,
  t,
  locale,
}: {
  history: HistoryPage;
  options: readonly ReadingPoint[];
  address: Address;
  openId: string | null;
  latestId: string;
  shownId?: string | null;
  compare?: { from?: string; to?: string };
  t: Translate;
  locale: string;
}) {
  const here: HealthAddress = { ...address, reading: openId && openId !== shownId ? openId : undefined, from: compare?.from, to: compare?.to };
  const rowHref = (id: string) => healthHref({ ...address, reading: id === shownId ? undefined : id, page: history.page });
  const folded = history.rows.slice(ROWS_SHOWN);
  const line = (row: HistoryPage["rows"][number]) => (
    <li key={row.id} aria-current={row.id === openId ? "true" : undefined}>
      <Link href={rowHref(row.id)} className="health-history-date">
        {dateTime(row.readAt, locale)}
      </Link>
      <span className="health-history-score">{row.score}</span>
      <span className="health-history-change" data-tone={toneOf(row.delta)}>
        {changeText(row, t)}
      </span>
      {row.id === latestId || row.id === openId ? <span className="oml-chip health-history-tag">{row.id === latestId ? t("history.latest") : t("history.open")}</span> : null}
    </li>
  );
  return (
    <section className="oml-card health-history" aria-labelledby="saude-historico-titulo" data-health="past-readings">
      <div className="oml-sp health-head">
        <h2 className="oml-h2 oml-section-title" id="saude-historico-titulo">
          <span className="oml-section-icon" aria-hidden="true">
            <History size={15} strokeWidth={1.8} />
          </span>
          {t("history.title")}
        </h2>
        <p className="oml-s health-support">{t("history.lede", { n: history.total })}</p>
      </div>
      {history.total < 2 ? (
        <p className="oml-s health-support" data-health="history-empty">
          {t("history.empty")}
        </p>
      ) : (
        <>
          <ol className="health-history-list">{history.rows.slice(0, ROWS_SHOWN).map(line)}</ol>
          {folded.length > 0 ? (
            <details className="oml-fold oml-fold-line" open={folded.some((row) => row.id === openId && row.id !== shownId)} data-health="earlier-readings">
              <summary>{t("history.earlier", { n: folded.length })}</summary>
              <ol className="health-history-list">{folded.map(line)}</ol>
            </details>
          ) : null}
          <Pager history={history} here={here} t={t} />
          <details className="oml-fold oml-fold-line" open={compare !== undefined} data-health="compare">
            <summary>{t("history.compareTitle")}</summary>
            <CompareForm key={address.business} options={options} address={address} from={compare?.from} to={compare?.to} t={t} locale={locale} />
          </details>
        </>
      )}
    </section>
  );
}
