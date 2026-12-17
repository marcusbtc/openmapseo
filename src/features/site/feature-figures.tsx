import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { SAMPLE_HEALTH_SCORE, healthCount } from "@/demo/health";
import { Figure } from "@/features/site/figure";
import type { FigureSlug } from "@/features/site/resources";

const ACTIVE: Record<FigureSlug, number> = {
  health: 1,
  competitors: 3,
  citations: 4,
  reports: 5,
  alerts: 2,
  campaigns: 3,
  "profile-protection": 1,
  "review-inbox": 2,
  posts: 4,
};

type Translate = (key: string, values?: Record<string, string | number>) => string;

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <span className="mini-kpi">
      <span>{label}</span>
      <span>{value}</span>
    </span>
  );
}

function health(t: Translate): ReactNode {
  return (
    <>
      <span className="mini-tag">{t("score")}</span>
      <span className="mini-score">
        <span>{SAMPLE_HEALTH_SCORE}</span>
        <span>{t("outOf")}</span>
      </span>
      <span className="mini-missing mini-self-start">{t("missing", { open: healthCount().open })}</span>
      {(["itemA", "itemB"] as const).map((key) => (
        <span key={key} className="mini-row">
          <span className="mini-name">{t(key)}</span>
          <span className="mini-chip" data-tone="bad">
            {t(`${key}Points`)}
          </span>
        </span>
      ))}
      {(["itemC", "itemD"] as const).map((key) => (
        <span key={key} className="mini-row">
          <span className="mini-name">{t(key)}</span>
          <span className="mini-chip" data-tone="ok">
            {t("ok")}
          </span>
        </span>
      ))}
    </>
  );
}

function competitors(t: Translate): ReactNode {
  return (
    <>
      <span className="mini-tag">{t("query")}</span>
      <span className="mini-kpis">
        <Kpi label={t("rank")} value={t("rankValue")} />
        <Kpi label={t("rating")} value={t("ratingValue")} />
      </span>
      {(["rowA", "rowB", "rowC", "rowD"] as const).map((key, index) => (
        <span key={key} className="mini-row" data-you={key === "rowC" ? "true" : undefined}>
          <span className="mini-rank">{index + 1}</span>
          <span className="mini-name">{t(key)}</span>
          {key === "rowC" ? <span className="mini-chip">{t("you")}</span> : null}
          <span className="mini-meta">{t(`${key}Meta`)}</span>
        </span>
      ))}
    </>
  );
}

const CITATION_ROWS = [
  { directory: "dirA", state: "stateA", tone: "ok" },
  { directory: "dirB", state: "stateB", tone: "bad" },
  { directory: "dirC", state: "stateC", tone: undefined },
] as const;

function citations(t: Translate): ReactNode {
  return (
    <>
      <span className="mini-kpis">
        <Kpi label={t("found")} value={t("foundValue")} />
        <Kpi label={t("match")} value={t("matchValue")} />
      </span>
      {CITATION_ROWS.map((row) => (
        <span key={row.directory} className="mini-row">
          <span className="mini-name">{t(row.directory)}</span>
          <span className="mini-chip" data-tone={row.tone}>
            {t(row.state)}
          </span>
        </span>
      ))}
      <span className="mini-tag">{t("missing")}</span>
    </>
  );
}

function reports(t: Translate): ReactNode {
  return (
    <>
      <span className="mini-row">
        <span className="mini-pair">
          <span>{t("client")}</span>
          <span>{t("status")}</span>
        </span>
        <span className="mini-chip" data-tone="ok">
          {t("opened")}
        </span>
      </span>
      <span className="mini-actions">
        <span className="mini-chip">{t("view")}</span>
        <span className="mini-chip">{t("pdf")}</span>
      </span>
      <span className="mini-brand">
        <span className="mini-brand-top">
          <span>{t("brand")}</span>
          <span>{t("month")}</span>
        </span>
        <span className="mini-brand-body">
          <span>{t("heading")}</span>
          <i className="mini-dash mini-dash-70" data-strong="true" />
          <i className="mini-dash mini-dash-50" />
          <i className="mini-dash mini-dash-80" />
        </span>
      </span>
    </>
  );
}

const ALERT_ROWS = [
  { title: "a", severity: "critical", tone: "bad" },
  { title: "b", severity: "important", tone: undefined },
  { title: "c", severity: "important", tone: undefined },
] as const;

function alerts(t: Translate): ReactNode {
  return (
    <>
      {ALERT_ROWS.map((row) => (
        <span key={row.title} className="mini-row">
          <span className="mini-pair">
            <span>{t(row.title)}</span>
            <span>{t(`${row.title}Detail`)}</span>
          </span>
          <span className="mini-chip" data-tone={row.tone}>
            {t(row.severity)}
          </span>
        </span>
      ))}
      <span className="mini-tag">{t("sent")}</span>
    </>
  );
}

const CAMPAIGN_ROWS = [
  { keyword: "rowA", state: "stateA", tone: "ok" },
  { keyword: "rowB", state: "stateB", tone: "bad" },
  { keyword: "rowC", state: "stateC", tone: "ok" },
] as const;

function campaigns(t: Translate): ReactNode {
  return (
    <>
      <span className="mini-tag">{t("schedule")}</span>
      <span className="mini-kpis">
        <Kpi label={t("grids")} value={t("gridsValue")} />
        <Kpi label={t("next")} value={t("nextValue")} />
      </span>
      {CAMPAIGN_ROWS.map((row) => (
        <span key={row.keyword} className="mini-row">
          <span className="mini-name">{t(row.keyword)}</span>
          <span className="mini-chip" data-tone={row.tone}>
            {t(row.state)}
          </span>
        </span>
      ))}
    </>
  );
}

const PROTECTION_ROWS = [
  { field: "fieldA", detail: "detailA", action: "restore", tone: "bad" },
  { field: "fieldB", detail: "detailB", action: "keep", tone: undefined },
  { field: "fieldC", detail: "detailC", action: "ok", tone: "ok" },
] as const;

function profileProtection(t: Translate): ReactNode {
  return (
    <>
      <span className="mini-tag">{t("status")}</span>
      {PROTECTION_ROWS.map((row) => (
        <span key={row.field} className="mini-row">
          <span className="mini-pair">
            <span>{t(row.field)}</span>
            <span>{t(row.detail)}</span>
          </span>
          <span className="mini-chip" data-tone={row.tone}>
            {t(row.action)}
          </span>
        </span>
      ))}
    </>
  );
}

const INBOX_ROWS = [
  { who: "whoA", where: "whereA", state: "stateA", tone: undefined },
  { who: "whoB", where: "whereB", state: "stateB", tone: undefined },
  { who: "whoC", where: "whereC", state: "stateC", tone: "ok" },
] as const;

function reviewInbox(t: Translate): ReactNode {
  return (
    <>
      <span className="mini-tag">{t("queue")}</span>
      {INBOX_ROWS.map((row) => (
        <span key={row.who} className="mini-row">
          <span className="mini-pair">
            <span>{t(row.who)}</span>
            <span>{t(row.where)}</span>
          </span>
          <span className="mini-chip" data-tone={row.tone}>
            {t(row.state)}
          </span>
        </span>
      ))}
    </>
  );
}

const POST_ROWS = [
  { title: "postA", day: "dayA", state: "stateA", tone: "ok" },
  { title: "postB", day: "dayB", state: "stateB", tone: undefined },
  { title: "postC", day: "dayC", state: "stateC", tone: undefined },
] as const;

function posts(t: Translate): ReactNode {
  return (
    <>
      <span className="mini-tag">{t("month")}</span>
      {POST_ROWS.map((row) => (
        <span key={row.title} className="mini-row">
          <span className="mini-pair">
            <span>{t(row.title)}</span>
            <span>{t(row.day)}</span>
          </span>
          <span className="mini-chip" data-tone={row.tone}>
            {t(row.state)}
          </span>
        </span>
      ))}
    </>
  );
}

const CONTENT: Record<FigureSlug, (t: Translate) => ReactNode> = {
  health,
  competitors,
  citations,
  reports,
  alerts,
  campaigns,
  "profile-protection": profileProtection,
  "review-inbox": reviewInbox,
  posts,
};

export async function FeatureFigure({ slug }: { slug: FigureSlug }) {
  const t = await getTranslations(`site.figures.${slug}`);
  return (
    <div className="feature-figure">
      <Figure titulo={t("title")} legenda={t("caption")} window={t("window")} active={ACTIVE[slug]}>
        {CONTENT[slug]((key, values) => t(key, values))}
      </Figure>
    </div>
  );
}
