import { AlertCircle, AlertTriangle, CircleDot } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { AuditView, CheckId } from "@/features/site-audit/analyze";
import { dateFormatter } from "@/platform/i18n/dates";

import type { Issue, Severity } from "./checks";
import { CRAWL_MAX_PAGES } from "./crawl";
import { countTones, groupIssues, issuesIn, pageTones, shortPath, TONES, type IssueGroup } from "./overview";
import { CrawlProgress, CrawlStart } from "./run";
import { CRAWLS_PER_DAY, crawlDetail, crawlsLeftToday, listCrawls, type CrawlDetail, type CrawlView } from "./store";

import "./site-crawl.css";

const GROUPS_SHOWN = 5;

export type CrawlTranslator = Awaited<ReturnType<typeof getTranslations<"app.siteCrawl">>>;

export type SiteCrawlState = { latest: CrawlView | null; done: CrawlDetail | null; history: CrawlView[]; left: number };

export async function siteCrawlState(accountId: string, profileId: string): Promise<SiteCrawlState> {
  const [history, left] = await Promise.all([listCrawls(accountId, profileId), crawlsLeftToday(accountId)]);
  const finished = history.find((crawl) => crawl.status === "done");
  const done = finished ? await crawlDetail(accountId, finished.id) : null;
  return { latest: history[0] ?? null, done, history, left };
}

export function crawlGroups(state: SiteCrawlState, openChecks: readonly CheckId[], view: AuditView): IssueGroup[] {
  return groupIssues(issuesIn(view, state.done?.summary?.issues ?? []), openChecks);
}

const SEVERITY_ICON = { high: AlertCircle, medium: AlertTriangle, low: CircleDot } as const;

function issueDetail(issue: Issue, t: CrawlTranslator): string | null {
  if (!issue.detail) return null;
  if (issue.code === "images_without_alt") return t("imagesCount", { n: Number(issue.detail) });
  if (issue.code === "product_data_incomplete") return issue.detail.split(", ").map((field) => t(`productField.${field}` as "productField.name")).join(", ");
  if (issue.code === "broken_page") {
    const [status, from] = issue.detail.split(" ← ");
    return from ? t("linkedFrom", { status: status!, page: shortPath(from) }) : issue.detail;
  }
  const sharedCount = (issue.code === "duplicate_title" || issue.code === "duplicate_description") && /^\d+$/.test(issue.detail);
  return sharedCount ? null : issue.detail;
}

function SeverityIcon({ severity, t }: { severity: Severity; t: CrawlTranslator }) {
  const Icon = SEVERITY_ICON[severity];
  return (
    <span className="sc-severity" data-severity={severity}>
      <Icon size={16} strokeWidth={2} aria-hidden="true" />
      <span className="cx-only-reader">{t(`severity.${severity}`)}</span>
    </span>
  );
}

function groupSize(group: IssueGroup, t: CrawlTranslator): string | null {
  const pages = new Set(group.issues.flatMap((issue) => (issue.url ? [issue.url] : []))).size;
  if (pages) return t("pageCount", { n: pages });
  return group.issues.length > 1 ? String(group.issues.length) : null;
}

function Group({ group, t }: { group: IssueGroup; t: CrawlTranslator }) {
  return (
    <li>
      <details className="sc-group" data-severity={group.severity}>
        <summary>
          <SeverityIcon severity={group.severity} t={t} />
          <span className="sc-group-name">{t(`issue.${group.code}`)}</span>
          <span className="sc-group-size">{groupSize(group, t)}</span>
        </summary>
        <div className="sc-group-body">
          <p>{t(`how.${group.code}`)}</p>
          <ul>
            {group.issues.map((issue, n) => {
              const detail = issueDetail(issue, t);
              return issue.url || detail ? (
                <li key={n}>
                  {issue.url ? (
                    <a href={issue.url} target="_blank" rel="noopener noreferrer nofollow">
                      {shortPath(issue.url)}
                    </a>
                  ) : null}
                  {detail ? <span>{detail}</span> : null}
                </li>
              ) : null;
            })}
          </ul>
        </div>
      </details>
    </li>
  );
}

function Groups({ groups, t }: { groups: readonly IssueGroup[]; t: CrawlTranslator }) {
  if (!groups.length) return <p className="oml-p">{t("noIssues")}</p>;
  const rest = groups.slice(GROUPS_SHOWN);
  return (
    <>
      <ul className="sc-groups">
        {groups.slice(0, GROUPS_SHOWN).map((group) => (
          <Group key={group.code} group={group} t={t} />
        ))}
      </ul>
      {rest.length ? (
        <details className="oml-fold oml-fold-line">
          <summary>{t("showMore", { n: rest.length })}</summary>
          <ul className="sc-groups">
            {rest.map((group) => (
              <Group key={group.code} group={group} t={t} />
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}

function PageShelf({ crawl, view, t }: { crawl: CrawlDetail; view: AuditView; t: CrawlTranslator }) {
  const pages = pageTones(crawl.pageRows.map((page) => page.url), issuesIn(view, crawl.summary?.issues ?? []));
  if (!pages.length) return null;
  const tones = countTones(pages);
  return (
    <div className="sc-shelf">
      <p className="sc-headline">{t("headline", { n: pages.length - tones.clear, total: pages.length })}</p>
      <div className="sc-sheets" data-many={pages.length > 60 ? "" : undefined} aria-hidden="true">
        {pages.map(({ url, tone }) => (
          <i key={url} data-tone={tone} title={shortPath(url)} />
        ))}
      </div>
      <ul className="sc-legend">
        {TONES.filter((tone) => tones[tone] > 0).map((tone) => (
          <li key={tone} data-tone={tone}>
            <strong>{tones[tone]}</strong> {t(`tone.${tone}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export async function SitePages({ state, groups, view, indexed, quickPages }: { state: SiteCrawlState; groups: readonly IssueGroup[]; view: AuditView; indexed: number | null; quickPages: ReactNode }) {
  const [t, locale] = await Promise.all([getTranslations("app.siteCrawl"), getLocale()]);
  const { latest, done } = state;
  const running = latest?.status === "running" ? { id: latest.id, pages: latest.pages, max: latest.maxPages } : null;
  const day = dateFormatter(locale, { day: "numeric", month: "short" });
  const diff = done?.diff ?? null;
  return (
    <section className="oml-card" aria-labelledby="site-pages-title" data-site-crawl="">
      <div className="oml-row oml-sp site-card-head">
        <h2 className="oml-h2" id="site-pages-title">
          {t("title")}
        </h2>
        {done ? <span className="oml-s">{t("lastRun", { date: day.format(done.createdAt) })}</span> : null}
      </div>
      {running ? <CrawlProgress key={running.id} running={running} /> : null}
      {latest?.status === "failed" ? (
        <p className="oml-s oml-bad" role="status">
          {t.has(`errors.${latest.error}`) ? t(`errors.${latest.error}`) : t("errors.failed")}
        </p>
      ) : null}
      {done ? (
        <>
          <PageShelf crawl={done} view={view} t={t} />
          {diff && (diff.added.length || diff.fixed.length) ? <p className="oml-s">{t("changeNote", { added: diff.added.length, fixed: diff.fixed.length })}</p> : null}
          <Groups groups={groups} t={t} />
        </>
      ) : (
        quickPages
      )}
      {indexed === null ? null : <p className="oml-s">{t("indexed", { n: indexed })}</p>}
    </section>
  );
}

function PageTable({ crawl, t }: { crawl: CrawlDetail; t: CrawlTranslator }) {
  return (
    <details className="oml-fold oml-fold-box">
      <summary>{t("pagesTitle")}</summary>
      <div className="oml-t-scroll" role="region" aria-label={t("pagesTitle")} tabIndex={0}>
        <table className="oml-t oml-t-rowhead oml-t-stack">
          <thead>
            <tr>
              <th scope="col">{t("colPage")}</th>
              <th scope="col">{t("colStatus")}</th>
              <th scope="col">{t("colTitle")}</th>
              <th scope="col">{t("colDescription")}</th>
              <th scope="col">{t("colH1")}</th>
            </tr>
          </thead>
          <tbody>
            {crawl.pageRows.map((page, n) => (
              <tr key={n}>
                <th scope="row" className="oml-mono sc-url">
                  {shortPath(page.url)}
                </th>
                <td data-label={t("colStatus")}>{page.status || "—"}</td>
                <td data-label={t("colTitle")}>{page.title ?? "—"}</td>
                <td className="sc-detail" data-label={t("colDescription")}>
                  {page.description ?? "—"}
                </td>
                <td data-label={t("colH1")}>{page.h1 ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <a className="oml-btn2 oml-sm sc-csv" href={`/app/site-audit/crawl-csv?id=${encodeURIComponent(crawl.id)}`} download data-crawl-csv="">
        {t("csv")}
      </a>
    </details>
  );
}

export async function CrawlFolds({ state, profileId, canRun }: { state: SiteCrawlState; profileId: string; canRun: boolean }) {
  const [t, locale] = await Promise.all([getTranslations("app.siteCrawl"), getLocale()]);
  const { latest, done, history, left } = state;
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const past = (crawl: CrawlView) => {
    const date = when.format(crawl.createdAt);
    if (crawl.status === "done") return t("historyLine", { date, issues: crawl.issueCount, pages: crawl.pages });
    return crawl.status === "failed" ? t("historyFailed", { date }) : t("running", { pages: crawl.pages, max: crawl.maxPages });
  };
  return (
    <>
      {done?.pageRows.length ? <PageTable crawl={done} t={t} /> : null}
      <details className="oml-fold oml-fold-box">
        <summary>{t("moreTitle")}</summary>
        <p className="oml-s">{t("lede", { max: CRAWL_MAX_PAGES, perDay: CRAWLS_PER_DAY })}</p>
        {done?.summary?.leftInQueue ? <p className="oml-s">{t("limitNote", { n: done.summary.leftInQueue })}</p> : null}
        <p className="oml-s">{t("left", { n: left })}</p>
        {canRun && left > 0 && latest?.status !== "running" ? <CrawlStart key={profileId} profileId={profileId} /> : null}
        {history.length > 1 ? (
          <div>
            <h3 className="oml-h3">{t("historyTitle")}</h3>
            <ul className="sc-history">
              {history.map((crawl) => (
                <li key={crawl.id} className="oml-li">
                  {past(crawl)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </details>
    </>
  );
}
