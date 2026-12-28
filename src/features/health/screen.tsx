import { TrendingUp } from "lucide-react";
import type { ReactNode } from "react";

import Link from "@/ui/app/link";
import { StateIcon, More, Summary } from "@/ui/state/state-view";
import { count, STATE_ATTR, type VisualState } from "@/ui/state/state";

import { signed, toneOf } from "./change";
import { dateTime, day } from "./dates";
import { FixList } from "./fix-list";
import { ITEM_ATTR, openFixes } from "./fixes";
import type { HealthScreen, IdItem, Origin, ProgressPoint } from "./health";
import { ScoreLine, ScoreTable, type ChartPoint } from "./history-chart";
import { ListingPreview } from "./listing";
import { ChecklistManual } from "./manual-checklist";
import type { Translate } from "./types";

function samplePoints(points: readonly ProgressPoint[], locale: string): ChartPoint[] {
  return points.slice(-24).map((p, i, all) => ({ key: p.at, at: Date.parse(`${p.at}T12:00:00Z`), score: p.score, label: day(p.at, locale), title: day(p.at, locale), current: i === all.length - 1 }));
}

function Progress({ points, origin, locale, t }: { points: readonly ChartPoint[]; origin: HealthScreen["origin"]; locale: string; t: Translate }) {
  const first = points[0];
  const last = points[points.length - 1];
  const delta = last.score - first.score;
  return (
    <section className="oml-card" aria-labelledby="saude-evolucao-titulo" data-health="history">
      <div className="oml-row oml-sp">
        <h2 className="oml-h2 oml-section-title" id="saude-evolucao-titulo">
          <span className="oml-section-icon" aria-hidden="true">
            <TrendingUp size={15} strokeWidth={1.8} />
          </span>
          {t("historyTitle")}
        </h2>
        {origin !== "exemplo" ? (
          <p className="health-delta" data-tone={toneOf(delta)}>
            {delta === 0 ? t("historyChangeNone", { date: first.label }) : t("historyChange", { delta: signed(delta), date: first.label })}
          </p>
        ) : null}
      </div>
      <ScoreLine points={points} t={t} width={560} className="health-chart--wide" />
      <ScoreLine points={points} t={t} width={330} className="health-chart--narrow" />
      {origin === "exemplo" ? <p className="oml-s health-support">{t("historyExample")}</p> : <ScoreTable points={points} t={t} />}
    </section>
  );
}

const ORIGIN_ATTR: Record<Origin, string> = { leitura: "reading", exemplo: "sample" };

const KEYWORD: Record<VisualState, string> = { ok: "ok", parcial: "partial", falta: "missing", desconhecido: "unknown" };

function HealthRow({ state, label, detail, ts, item }: { state: VisualState | "manual"; label: ReactNode; detail?: ReactNode; ts: Translate; item?: IdItem }) {
  return (
    <li className="state-line" data-state={state === "manual" ? state : STATE_ATTR[state]} data-item={item ? ITEM_ATTR[item] : undefined}>
      <span className="health-state">
        {state === "manual" ? null : (
          <>
            <StateIcon state={state} size={14} />
            <span className="state-word">{ts(KEYWORD[state])}</span>
          </>
        )}
      </span>
      <span className="health-item">
        <span className="state-label">{label}</span>
        {detail ? <span className="state-detail">{detail}</span> : null}
      </span>
    </li>
  );
}

function changeOf(chart: readonly ChartPoint[], t: Translate): { text: string; tone: "up" | "down" | undefined } | null {
  if (chart.length < 2) return null;
  const now = chart.findIndex((point) => point.current);
  const at = now < 0 ? chart.length - 1 : now;
  if (at === 0) return null;
  const delta = chart[at].score - chart[at - 1].score;
  const date = chart[at - 1].label;
  return { text: delta === 0 ? t("historyChangeNone", { date }) : t("historyChange", { delta: signed(delta), date }), tone: toneOf(delta) };
}

export function HealthScreenContent({
  screen,
  t,
  ts,
  locale,
  readAt,
  reading,
  storage,
  footer,
  points,
  notice,
  history,
  suggestions,
  past = false,
}: {
  screen: HealthScreen;
  t: Translate;
  ts: Translate;
  locale: string;
  readAt: Date | null;
  reading: ReactNode;
  storage: string;
  footer?: ReactNode;
  points?: readonly ChartPoint[];
  notice?: ReactNode;
  history?: ReactNode;
  suggestions?: ReactNode;
  past?: boolean;
}) {
  const chart = points ?? samplePoints(screen.progress, locale);
  const real = screen.origin === "leitura";
  const tally = count([...screen.items.map((i): VisualState => i.state), ...screen.unknown.map((): VisualState => "desconhecido")]);
  const googleValue = screen.googleRating === null ? "" : screen.googleRating.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fixes = openFixes(screen.items);
  const upToDate = screen.items.filter((i) => i.state === "ok");
  const closedItems = upToDate.length + screen.unknown.length;
  const change = changeOf(chart, t);
  return (
    <div className="health" data-health="screen" data-origin={ORIGIN_ATTR[screen.origin]}>
      {!real ? (
        <p className="oml-notice" data-health="sample">
          <span className="oml-chip">{t("exampleChip")}</span>
          <span>{t("exampleNotice")}</span>
        </p>
      ) : null}
      {notice}

      <section className="oml-hero oml-hero-wide health-hero" aria-labelledby="saude-nota-titulo" data-health="summary">
        <div className="oml-hero-panel health-hero-text">
          <h2 className="health-hero-label" id="saude-nota-titulo">
            {t("scoreLabel")}
          </h2>
          <p className="health-hero-score">
            <strong>{screen.score}</strong> <span>{t("outOf")}</span>
          </p>
          <p className="health-hero-verdict">{fixes.length === 0 ? t("verdictDone", { n: screen.items.length }) : t("verdict", { n: fixes.length })}</p>
          {change ? (
            <p className="health-hero-change" data-tone={change.tone}>
              {change.text}
            </p>
          ) : null}
          <Summary count={tally} ts={ts} />
          <div className="health-hero-foot">
            {readAt ? <p className="health-read-at">{t("readAt", { date: dateTime(readAt, locale) })}</p> : null}
            {reading}
          </div>
        </div>
        <div className="health-stage">
          <ListingPreview
            name={screen.name}
            profile={screen.profile}
            items={screen.items}
            rating={screen.googleRating === null ? t("noGoogleRating") : t("googleRating", { value: googleValue, total: screen.reviewCount })}
            linked={fixes.length > 0}
            t={t}
          />
        </div>
      </section>

      <section className="oml-card" aria-labelledby="saude-itens-titulo" data-health="fixes">
        <h2 className="oml-h2" id="saude-itens-titulo">
          {fixes.length > 0 ? t(past ? "fixTitlePast" : "fixTitle") : ts("nothingToFix")}
        </h2>
        {fixes.length > 0 ? <FixList fixes={fixes} actions={!past} t={t} ts={ts} /> : null}
        {closedItems > 0 ? (
          <More summary={screen.unknown.length > 0 ? ts("showDoneUnknown", { n: closedItems }) : ts("showDone", { n: closedItems })}>
            <ul className="state-list" data-health="closed">
              {upToDate.map((item) => (
                <HealthRow key={item.id} state="ok" ts={ts} label={t(`item.${item.id}`)} detail={t(`detail.${item.detail.key}`, item.detail.values)} item={item.id} />
              ))}
              {screen.unknown.map((id) => (
                <HealthRow key={id} state="desconhecido" ts={ts} label={t(`item.${id}`)} item={id} />
              ))}
            </ul>
          </More>
        ) : null}
      </section>

      <div className="health-past-row" data-columns={(chart.length > 1 || suggestions) && history ? 2 : 1}>
        <div className="health-past-main">
          {chart.length > 1 ? <Progress points={chart} origin={screen.origin} locale={locale} t={t} /> : null}
          {suggestions}
        </div>
        {history}
      </div>

      <div className="oml-folds" data-health="more">
        <details className="oml-fold oml-fold-box">
          <summary>{t("askTitle")}</summary>
          <ul className="state-list">
            {screen.ask.map((row) =>
              row.source === "nota" ? (
                <HealthRow key={row.id} state={row.state === "sem_leitura" ? "desconhecido" : row.state} ts={ts} label={t(`item.${row.id as IdItem}`)} />
              ) : (
                <HealthRow key={row.id} state="manual" ts={ts} label={t("item.faq-site")} detail={t("askManual")} />
              ),
            )}
          </ul>
        </details>
        <details className="oml-fold oml-fold-box">
          <summary>{t("manualTitle")}</summary>
          <p className="oml-s health-support">{t("manualLede")}</p>
          <ChecklistManual storage={storage} items={screen.manual.map((id) => ({ id, title: t(`manual.${id}.title`), detail: t(`manual.${id}.detail`) }))} />
        </details>
        {footer}
      </div>
    </div>
  );
}

export function NoProfile({ t }: { t: Translate }) {
  return (
    <section className="oml-empty" data-health="no-profile">
      <p className="oml-p">{t("noProfile")}</p>
      <Link className="oml-btn" href="/app/profile">
        {t("openProfile")}
      </Link>
    </section>
  );
}

export function NoReading({ name, t, reading }: { name: string; t: Translate; reading: ReactNode }) {
  return (
    <section className="oml-hero oml-hero-wide health-hero" aria-labelledby="saude-primeira-titulo" data-health="no-reading">
      <div className="oml-hero-panel health-hero-text">
        <h2 className="health-hero-pitch" id="saude-primeira-titulo">
          {t("firstTitle")}
        </h2>
        <p className="health-hero-verdict">{t("noReading", { name })}</p>
        <div className="health-hero-foot">{reading}</div>
      </div>
      <div className="health-stage">
        <ListingPreview name={name} profile={null} items={[]} linked={false} t={t} />
      </div>
    </section>
  );
}
