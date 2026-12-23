import { Activity, ListChecks, TrendingUp } from "lucide-react";
import Link from "@/ui/app/link";
import type { CSSProperties, ReactNode } from "react";

import { StateIcon, More, Summary } from "@/ui/state/state-view";
import { count, STATE_ATTR, type VisualState } from "@/ui/state/state";
import { type IdItem, type Origin, type ProgressPoint, type HealthScreen } from "@/features/health/health";

import { ScoreLine, ScoreTable, type ChartPoint } from "./history-chart";
import { ChecklistManual } from "./manual-checklist";
import type { Translate } from "./types";
import { dateFormatter } from "@/platform/i18n/dates";

export function day(iso: string, locale: string): string {
  const [year, mes, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(Date.UTC(year, mes - 1, d, 12)));
}

export function dateTime(data: Date, locale: string): string {
  return dateFormatter(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(data);
}

export function readingDay(data: Date): string {
  const parts = dateFormatter("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(data);
  const value = (kind: string) => parts.find((p) => p.type === kind)?.value ?? "";
  return `${value("year")}-${value("month")}-${value("day")}`;
}

function samplePoints(pontos: readonly ProgressPoint[], locale: string): ChartPoint[] {
  return pontos.slice(-24).map((p, i, all) => ({ key: p.em, at: Date.parse(`${p.em}T12:00:00Z`), score: p.nota, label: day(p.em, locale), title: day(p.em, locale), current: i === all.length - 1 }));
}

function Progress({ pontos, origem, locale, t }: { pontos: readonly ChartPoint[]; origem: HealthScreen["origem"]; locale: string; t: Translate }) {
  const first = pontos[0];
  const last = pontos[pontos.length - 1];
  const delta = last.score - first.score;
  return (
    <section className="health-panel" aria-labelledby="saude-evolucao-titulo" data-health="history">
      <div className="oml-sp health-head">
        <h2 className="oml-section-title health-section" id="saude-evolucao-titulo">
          <span className="oml-section-icon" aria-hidden="true">
            <TrendingUp size={15} strokeWidth={1.8} />
          </span>
          {t("historyTitle")}
        </h2>
        {origem !== "exemplo" ? (
          <p className="health-delta" data-tone={delta > 0 ? "up" : delta < 0 ? "down" : undefined}>
            {delta === 0 ? t("historyChangeNone", { date: first.label }) : t("historyChange", { delta: `${delta > 0 ? "+" : "−"}${Math.abs(delta)}`, date: first.label })}
          </p>
        ) : null}
      </div>
      <ScoreLine points={pontos} t={t} width={560} className="health-chart--wide" />
      <ScoreLine points={pontos} t={t} width={330} className="health-chart--narrow" />
      {origem === "exemplo" ? <p className="oml-s health-support">{t("historyExample")}</p> : <ScoreTable points={pontos} t={t} />}
    </section>
  );
}

const ITEM_ATTR: Record<IdItem, string> = { reivindicado: "claimed", categoria: "category", descricao: "description", telefone: "phone", site: "website", horario: "hours", endereco: "address", capa: "cover", fotos: "photos", servicos: "services", atributos: "attributes" };
const ORIGIN_ATTR: Record<Origin, string> = { leitura: "reading", exemplo: "sample" };

const KEYWORD: Record<VisualState, string> = { ok: "ok", parcial: "partial", falta: "missing", desconhecido: "unknown" };

function HealthRow({ estado, rotulo, detalhe, extra, ts, item }: { estado: VisualState | "manual"; rotulo: ReactNode; detalhe?: ReactNode; extra?: ReactNode; ts: Translate; item?: IdItem }) {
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
      {extra ? <span className="state-extra">{extra}</span> : null}
    </li>
  );
}

function ScoreRing({ nota, t }: { nota: number; t: Translate }) {
  const ringRadius = 45;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const clampedScore = Math.max(0, Math.min(100, nota));
  const ringOffset = ringCircumference * (1 - clampedScore / 100);
  const scoreTone = nota >= 80 ? "ok" : nota >= 50 ? "warn" : "bad";
  const ringStroke = scoreTone === "ok" ? "var(--color-success)" : scoreTone === "warn" ? "var(--color-notice)" : "var(--color-error)";
  const ringStyle = {
    "--ring-circ": ringCircumference.toFixed(1),
    "--ring-offset": ringOffset.toFixed(1),
  } as CSSProperties;
  return (
    <div className="health-ring-wrap">
      <svg width={108} height={108} viewBox="0 0 108 108" className="health-ring-svg" aria-hidden="true">
        <circle cx="54" cy="54" r={ringRadius} fill="none" stroke="var(--oml-line)" strokeWidth="8" />
        {clampedScore > 0 ? (
          <circle
            className="health-ring-progress"
            cx="54"
            cy="54"
            r={ringRadius}
            fill="none"
            stroke={ringStroke}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={ringCircumference.toFixed(1)}
            strokeDashoffset={ringOffset.toFixed(1)}
            style={ringStyle}
            transform="rotate(-90 54 54)"
          />
        ) : null}
      </svg>
      <p className="health-score">
        <strong>{nota}</strong>
        <span>{t("outOf")}</span>
      </p>
    </div>
  );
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
}) {
  const chart = pontos ?? samplePoints(tela.evolucao, locale);
  const real = tela.origem === "leitura";
  const tally = count([...tela.items.map((i): VisualState => i.estado), ...tela.unknown.map((): VisualState => "desconhecido")]);
  const googleValue = tela.notaGoogle === null ? "" : tela.notaGoogle.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const act = tela.items.filter((i) => i.estado === "falta" || i.estado === "parcial").sort((a, b) => (a.estado === b.estado ? 0 : a.estado === "falta" ? -1 : 1));
  const upToDate = tela.items.filter((i) => i.estado === "ok");
  const closedItems = upToDate.length + tela.unknown.length;
  return (
    <div className="health" data-health="screen" data-origin={ORIGIN_ATTR[tela.origem]}>
      {!real ? (
        <p className="oml-notice" data-health="sample">
          <span className="oml-chip">{t("exampleChip")}</span>
          <span>{t("exampleNotice")}</span>
        </p>
      ) : null}
      {aviso}

      <div className="oml-card health-top" data-columns={chart.length > 1 ? 2 : 1}>
        <section className="health-panel health-score-panel" aria-labelledby="saude-nota-titulo">
          <h2 className="oml-section-title health-section" id="saude-nota-titulo">
            <span className="oml-section-icon" aria-hidden="true">
              <Activity size={15} strokeWidth={1.8} />
            </span>
            {t("scoreLabel")}
          </h2>
          <ScoreRing nota={tela.nota} t={t} />
          <p className="oml-s health-support">
            {tela.notaGoogle === null ? t("noGoogleRating") : t("googleRating", { value: googleValue, total: tela.totalAvaliacoes })}
            {lidaEm ? <span className="health-read-at"> · {t("readAt", { date: dateTime(lidaEm, locale) })}</span> : null}
          </p>
          {leitura}
        </section>
        {chart.length > 1 ? <Progress pontos={chart} origem={tela.origem} locale={locale} t={t} /> : null}
      </div>
      {historico}

      <section className="oml-card oml-compact health-items" aria-labelledby="saude-itens-titulo" data-health="summary">
        <div className="oml-sp health-head">
          <h2 className="oml-h2 oml-section-title" id="saude-itens-titulo">
            <span className="oml-section-icon" aria-hidden="true">
              <ListChecks size={15} strokeWidth={1.8} />
            </span>
            {t("itemsTitle")}
          </h2>
          <Summary count={tally} ts={ts} />
        </div>
        {act.length > 0 ? (
          <ul className="state-list" data-health="act">
            {act.map((item) => (
              <HealthRow
                key={item.id}
                estado={item.estado}
                ts={ts}
                rotulo={t(`item.${item.id}`)}
                detalhe={t(`detail.${item.detalhe.chave}`, item.detalhe.valores)}
                extra={item.pointsLost > 0 ? `−${t("points", { n: item.pointsLost })}` : null}
                item={item.id}
              />
            ))}
          </ul>
        ) : tela.unknown.length === 0 ? (
          <p className="oml-s health-support">{ts("nothingToFix")}</p>
        ) : null}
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

      <div className="oml-folds health-folds" data-health="more">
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
    <section className="oml-empty health-empty" data-health="no-profile">
      <p className="oml-p">{t("noProfile")}</p>
      <Link className="oml-btn" href="/app/profile">
        {t("openProfile")}
      </Link>
    </section>
  );
}

export function NoReading({ nome: name, t, leitura }: { nome: string; t: Translate; leitura: ReactNode }) {
  return (
    <section className="oml-empty health-empty" data-health="no-reading">
      <p className="oml-p">{t("noReading", { name })}</p>
      {leitura}
    </section>
  );
}
