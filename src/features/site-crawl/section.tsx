import { getLocale, getTranslations } from "next-intl/server";

import { CardTop, MapTile } from "@/features/reports/parts";
import { dateFormatter } from "@/platform/i18n/dates";

import type { Issue } from "./checks";
import { CRAWL_MAX_PAGES } from "./crawl";
import { CrawlRunner } from "./run";
import { CRAWLS_PER_DAY, crawlsLeftToday, latestCrawl, listCrawls } from "./store";

import "./site-crawl.css";

const FIRST_ROWS = 60;
const SEVERITY_ATTR = { high: "high", medium: "medium", low: "low" } as const;

type CrawlTranslator = Awaited<ReturnType<typeof getTranslations<"app.siteCrawl">>>;

function shortPath(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname === "/" && !u.search ? u.hostname.replace(/^www\./, "") : `${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}

function CrawlIssues({ issues, t }: { issues: Issue[]; t: CrawlTranslator }) {
  const issueRow = (i: Issue, key: string) => (
    <tr key={key} data-severity={SEVERITY_ATTR[i.severity]}>
      <td data-label={t("colSeverity")}>
        <span className="oml-chip sc-sev" data-severity={SEVERITY_ATTR[i.severity]}>
          {t(`severity.${i.severity}`)}
        </span>
      </td>
      <th scope="row">{t(`issue.${i.code}`)}</th>
      <td className="oml-mono sc-url" data-label={t("colPage")}>
        {i.url ? (
          <a href={i.url} target="_blank" rel="noopener noreferrer nofollow">
            {shortPath(i.url)}
          </a>
        ) : (
          t("wholeSite")
        )}
      </td>
      <td className="sc-detail" data-label={t("colDetail")}>
        {i.detail ?? "—"}
      </td>
    </tr>
  );
  const head = (
    <thead>
      <tr>
        <th scope="col">{t("colSeverity")}</th>
        <th scope="col">{t("colIssue")}</th>
        <th scope="col">{t("colPage")}</th>
        <th scope="col">{t("colDetail")}</th>
      </tr>
    </thead>
  );

  return (
    <>
      <h3 className="oml-h3" id="site-crawl-issues">
        {t("issuesTitle")}
      </h3>
      {issues.length ? (
        <>
          <div className="oml-t-scroll">
            <table className="oml-t oml-t-rowhead oml-t-stack" aria-labelledby="site-crawl-issues">
              {head}
              <tbody>{issues.slice(0, FIRST_ROWS).map((i, n) => issueRow(i, `${n}`))}</tbody>
            </table>
          </div>
          {issues.length > FIRST_ROWS ? (
            <details className="oml-fold">
              <summary>{t("showMore", { n: issues.length })}</summary>
              <div className="oml-t-scroll">
                <table className="oml-t oml-t-rowhead oml-t-stack">
                  {head}
                  <tbody>{issues.slice(FIRST_ROWS).map((i, n) => issueRow(i, `more-${n}`))}</tbody>
                </table>
              </div>
            </details>
          ) : null}
        </>
      ) : (
        <p className="oml-s">{t("noIssues")}</p>
      )}
    </>
  );
}

export async function CrawlSection({ accountId, profileId, canRun }: { accountId: string; profileId: string; canRun: boolean }) {
  const [t, locale, latest, history, left] = await Promise.all([getTranslations("app.siteCrawl"), getLocale(), latestCrawl(accountId, profileId), listCrawls(accountId, profileId), crawlsLeftToday(accountId)]);
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const running = latest?.status === "running" ? { id: latest.id, pages: latest.pages, max: latest.maxPages } : null;
  const done = history.find((c) => c.status === "done");
  const shown = latest?.status === "done" ? latest : null;
  const summary = shown?.summary ?? null;
  const counts = { high: 0, medium: 0, low: 0 };
  for (const i of summary?.issues ?? []) counts[i.severity] += 1;
  const issues = summary?.issues ?? [];

  return (
    <section className="oml-card sc-card" aria-labelledby="site-crawl-title" data-site-crawl="">
      <CardTop id="site-crawl-title" titulo={t("title")} nivel={2}>
        {shown ? (
          <a className="oml-btn3 oml-sm" href={`/app/site-audit/crawl-csv?id=${encodeURIComponent(shown.id)}`} download data-crawl-csv="">
            {t("csv")}
          </a>
        ) : null}
      </CardTop>
      <p className="oml-s">{t("lede", { max: CRAWL_MAX_PAGES, perDay: CRAWLS_PER_DAY })}</p>
      <p className="oml-s">
        {done ? t("lastRun", { date: when.format(done.createdAt) }) : t("never")} · {t("left", { n: left })}
      </p>
      <CrawlRunner key={profileId} profileId={profileId} canRun={canRun && left > 0} running={running} />
      {latest?.status === "failed" ? (
        <p className="oml-s oml-bad" role="status">
          {t.has(`errors.${latest.error}`) ? t(`errors.${latest.error}`) : t("errors.failed")}
        </p>
      ) : null}

      {shown && summary ? (
        <>
          <div className="oml-g4 cx-tool-stats">
            <MapTile rotulo={t("scoreLabel")} valor={String(summary.score)} nota={t("scoreNote")} />
            <MapTile rotulo={t("pagesRead")} valor={String(summary.pages)} nota={t("pagesNote", { broken: summary.brokenPages, blocked: summary.robotsBlocked })} />
            <MapTile rotulo={t("issuesLabel")} valor={String(issues.length)} nota={t("issuesNote", counts)} />
            {shown.diff ? (
              <MapTile
                rotulo={t("changeLabel")}
                valor={shown.diff.scoreChange === null ? "—" : `${shown.diff.scoreChange > 0 ? "+" : shown.diff.scoreChange < 0 ? "−" : ""}${Math.abs(shown.diff.scoreChange)}`}
                nota={t("changeNote", { added: shown.diff.added.length, fixed: shown.diff.fixed.length })}
              />
            ) : null}
          </div>
          {summary.leftInQueue > 0 ? <p className="oml-s">{t("limitNote", { n: summary.leftInQueue })}</p> : null}

          <CrawlIssues issues={issues} t={t} />

          <details className="oml-fold oml-fold-box">
            <summary>{t("pagesTitle")}</summary>
            <div className="oml-t-scroll">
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
                  {shown.pageRows.map((p) => (
                    <tr key={p.url}>
                      <th scope="row" className="oml-mono sc-url">
                        {shortPath(p.url)}
                      </th>
                      <td data-label={t("colStatus")}>{p.status || "—"}</td>
                      <td data-label={t("colTitle")}>{p.title ?? "—"}</td>
                      <td className="sc-detail" data-label={t("colDescription")}>
                        {p.description ?? "—"}
                      </td>
                      <td data-label={t("colH1")}>{p.h1 ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : null}

      {history.length > 1 ? (
        <details className="oml-fold oml-fold-box">
          <summary>{t("historyTitle")}</summary>
          <ul className="sc-history">
            {history.map((c) => (
              <li key={c.id} className="oml-li">
                {c.status === "done" ? t("historyLine", { date: when.format(c.createdAt), score: c.score ?? 0, issues: c.issueCount, pages: c.pages }) : c.status === "failed" ? t("historyFailed", { date: when.format(c.createdAt) }) : t("running", { pages: c.pages, max: c.maxPages })}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
