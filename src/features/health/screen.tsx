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

function samplePoints(pontos: readonly ProgressPoint[], locale: string): ChartPoint[] {
  return pontos.slice(-24).map((p, i, all) => ({ key: p.em, at: Date.parse(`${p.em}T12:00:00Z`), score: p.nota, label: day(p.em, locale), title: day(p.em, locale), current: i === all.length - 1 }));
}

function Progress({ pontos, origem, locale, t }: { pontos: readonly ChartPoint[]; origem: HealthScreen["origem"]; locale: string; t: Translate }) {
  const first = pontos[0];
  const last = pontos[pontos.length - 1];
  const delta = last.score - first.score;
  return (
    <section className="oml-card" aria-labelledby="saude-evolucao-titulo" data-health="history">
      <div className="oml-sp health-head">
        <h2 className="oml-h2 oml-section-title" id="saude-evolucao-titulo">
          <span className="oml-section-icon" aria-hidden="true">
            <TrendingUp size={15} strokeWidth={1.8} />
          </span>
          {t("historyTitle")}
        </h2>
        {origem !== "exemplo" ? (
          <p className="health-delta" data-tone={toneOf(delta)}>
            {delta === 0 ? t("historyChangeNone", { date: first.label }) : t("historyChange", { delta: signed(delta), date: first.label })}
          </p>
        ) : null}
      </div>
      <ScoreLine points={pontos} t={t} width={560} className="health-chart--wide" />
      <ScoreLine points={pontos} t={t} width={330} className="health-chart--narrow" />
      {origem === "exemplo" ? <p className="oml-s health-support">{t("historyExample")}</p> : <ScoreTable points={pontos} t={t} />}
    </section>
  );
}

const ORIGIN_ATTR: Record<Origin, string> = { leitura: "reading", exemplo: "sample" };

const KEYWORD: Record<VisualState, string> = { ok: "ok", parcial: "partial", falta: "missing", desconhecido: "unknown" };

function HealthRow({ estado, rotulo, detalhe, ts, item }: { estado: VisualState | "manual"; rotulo: ReactNode; detalhe?: ReactNode; ts: Translate; item?: IdItem }) {
  return (
    <li className="state-line" data-state={estado === "manual" ? estado : STATE_ATTR[estado]} data-item={item ? ITEM_ATTR[item] : undefined}>
      <span className="health-state">
        {estado === "manual" ? null : (
          <>
            <StateIcon estado={estado} tamanho={14} />
            <span className="state-word">{ts(KEYWORD[estado])}</span>
          </>
        )}
      </span>
      <span className="health-item">
        <span className="state-label">{rotulo}</span>
        {detalhe ? <span className="state-detail">{detalhe}</span> : null}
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
  tela,
  t,
  ts,
  locale,
  lidaEm,
  leitura,
  storage,
  rodape,
  pontos,
  aviso,
  historico,
  suggestions,
  past = false,
}: {
  tela: HealthScreen;
  t: Translate;
  ts: Translate;
  locale: string;
  lidaEm: Date | null;
  leitura: ReactNode;
  storage: string;
  rodape?: ReactNode;
  pontos?: readonly ChartPoint[];
  aviso?: ReactNode;
  historico?: ReactNode;
  suggestions?: ReactNode;
  past?: boolean;
}) {
  const chart = pontos ?? samplePoints(tela.evolucao, locale);
  const real = tela.origem === "leitura";
  const tally = count([...tela.items.map((i): VisualState => i.estado), ...tela.unknown.map((): VisualState => "desconhecido")]);
  const googleValue = tela.notaGoogle === null ? "" : tela.notaGoogle.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const fixes = openFixes(tela.items);
  const upToDate = tela.items.filter((i) => i.estado === "ok");
  const closedItems = upToDate.length + tela.unknown.length;
  const change = changeOf(chart, t);
  return (
    <div className="health" data-health="screen" data-origin={ORIGIN_ATTR[tela.origem]}>
      {!real ? (
        <p className="oml-notice" data-health="sample">
          <span className="oml-chip">{t("exampleChip")}</span>
          <span>{t("exampleNotice")}</span>
        </p>
      ) : null}
      {aviso}

      <section className="health-hero" aria-labelledby="saude-nota-titulo" data-health="summary">
        <div className="health-hero-text">
          <h2 className="health-hero-label" id="saude-nota-titulo">
            {t("scoreLabel")}
          </h2>
          <p className="health-hero-score">
            <strong>{tela.nota}</strong> <span>{t("outOf")}</span>
          </p>
          <p className="health-hero-verdict">{fixes.length === 0 ? t("verdictDone", { n: tela.items.length }) : t("verdict", { n: fixes.length })}</p>
          {change ? (
            <p className="health-hero-change" data-tone={change.tone}>
              {change.text}
            </p>
          ) : null}
          <Summary count={tally} ts={ts} />
          <div className="health-hero-foot">
            {lidaEm ? <p className="health-read-at">{t("readAt", { date: dateTime(lidaEm, locale) })}</p> : null}
            {leitura}
          </div>
        </div>
        <div className="health-stage">
          <ListingPreview
            name={tela.nome}
            profile={tela.profile}
            items={tela.items}
            rating={tela.notaGoogle === null ? t("noGoogleRating") : t("googleRating", { value: googleValue, total: tela.totalAvaliacoes })}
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
          <More resumo={tela.unknown.length > 0 ? ts("showDoneUnknown", { n: closedItems }) : ts("showDone", { n: closedItems })}>
            <ul className="state-list" data-health="closed">
              {upToDate.map((item) => (
                <HealthRow key={item.id} estado="ok" ts={ts} rotulo={t(`item.${item.id}`)} detalhe={t(`detail.${item.detalhe.chave}`, item.detalhe.valores)} item={item.id} />
              ))}
              {tela.unknown.map((id) => (
                <HealthRow key={id} estado="desconhecido" ts={ts} rotulo={t(`item.${id}`)} item={id} />
              ))}
            </ul>
          </More>
        ) : null}
      </section>

      <div className="health-past-row" data-columns={(chart.length > 1 || suggestions) && historico ? 2 : 1}>
        <div className="health-past-main">
          {chart.length > 1 ? <Progress pontos={chart} origem={tela.origem} locale={locale} t={t} /> : null}
          {suggestions}
        </div>
        {historico}
      </div>

      <div className="oml-folds" data-health="more">
        <details className="oml-fold oml-fold-box">
          <summary>{t("askTitle")}</summary>
          <ul className="state-list">
            {tela.ask.map((row) =>
              row.origem === "nota" ? (
                <HealthRow key={row.id} estado={row.estado === "sem_leitura" ? "desconhecido" : row.estado} ts={ts} rotulo={t(`item.${row.id as IdItem}`)} />
              ) : (
                <HealthRow key={row.id} estado="manual" ts={ts} rotulo={t("item.faq-site")} detalhe={t("askManual")} />
              ),
            )}
          </ul>
        </details>
        <details className="oml-fold oml-fold-box">
          <summary>{t("manualTitle")}</summary>
          <p className="oml-s health-support">{t("manualLede")}</p>
          <ChecklistManual storage={storage} items={tela.manual.map((id) => ({ id, titulo: t(`manual.${id}.title`), detalhe: t(`manual.${id}.detail`) }))} />
        </details>
        {rodape}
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

export function NoReading({ nome: name, t, leitura }: { nome: string; t: Translate; leitura: ReactNode }) {
  return (
    <section className="health-hero" aria-labelledby="saude-primeira-titulo" data-health="no-reading">
      <div className="health-hero-text">
        <h2 className="health-hero-pitch" id="saude-primeira-titulo">
          {t("firstTitle")}
        </h2>
        <p className="health-hero-verdict">{t("noReading", { name })}</p>
        <div className="health-hero-foot">{leitura}</div>
      </div>
      <div className="health-stage">
        <ListingPreview name={name} profile={null} items={[]} linked={false} t={t} />
      </div>
    </section>
  );
}
