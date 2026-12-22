import type { ReactNode } from "react";

import { top3Percent } from "@/features/grid/model";
import type { ReportData } from "@/features/reports/report-data";
import { shortDate, type ReportLanguage } from "@/features/reports/report-period";
import type { Section, Translate } from "@/features/reports/report-sections";
import { Chip, delta } from "@/features/reports/shared-delta";

function band(rank: number): "r1" | "r2" | "r3" | "r4" {
  if (rank <= 3) return "r1";
  if (rank <= 10) return "r2";
  if (rank <= 15) return "r3";
  return "r4";
}

function Card({ s, children, skip = 0 }: { s: Section; children?: ReactNode; skip?: number }) {
  const empty = s.destaque === null && !s.semNumero;
  return (
    <section className="rp-card" data-empty={empty ? "" : undefined} data-wide={s.id === "rankTracking" ? "" : undefined} aria-labelledby={`rp-${s.id}`}>
      <h2 id={`rp-${s.id}`} className="rp-h2">
        {s.titulo}
      </h2>
      {children}
      <ul className="rp-lines">
        {s.linhas.slice(skip).map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
    </section>
  );
}

function Ring({ nota }: { nota: number }) {
  const r = 34;
  const back = 2 * Math.PI * r;
  const full = Math.max(0, Math.min(100, nota)) / 100;
  return (
    <div className="rp-ring">
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r={r} className="rp-ring-rail" />
        <circle cx="40" cy="40" r={r} className="rp-ring-full" strokeDasharray={`${back * full} ${back}`} transform="rotate(-90 40 40)" />
      </svg>
      <span className="rp-ring-num">{nota}</span>
    </div>
  );
}

function Bar({ parts }: { parts: Array<{ rotulo: string; valor: number; className: string; texto: string }> }) {
  const total = parts.reduce((t, p) => t + p.valor, 0);
  if (!total) return null;
  return (
    <div className="rp-bar-block">
      <div className="rp-bar" aria-hidden="true">
        {parts.map((p) => (p.valor > 0 ? <span key={p.rotulo} className={p.className} style={{ flexGrow: p.valor }} /> : null))}
      </div>
      <ul className="rp-legend">
        {parts.map((p) => (
          <li key={p.rotulo}>
            <span className={`rp-dot ${p.className}`} aria-hidden="true" />
            {p.rotulo} <b className="rp-mono">{p.texto}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function sectionBody(s: Section, d: ReportData, num: (n: number, houses?: number) => string, t: Translate, lang: ReportLanguage): ReactNode {
  if (s.id === "saude" && d.health) {
    return (
      <div className="rp-highlight-line">
        <Ring nota={d.health.score} />
        <p className="rp-sub-num">{t("ui.kpiHealthNote")}</p>
      </div>
    );
  }
  if (s.id === "grade" && d.grid) {
    return (
      <ul className="rp-keywords">
        {d.grid.keywords.map((p) => (
          <li key={`${p.keyword}-${p.size}`}>
            <span className={`rp-pin rp-${band(p.average)}`}>{num(p.average, 1)}</span>
            <span className="rp-keyword">
              <b>{p.keyword}</b>
              <span className="rp-top3" aria-hidden="true">
                <span style={{ width: `${top3Percent(p.inTop3, p.total)}%` }} />
              </span>
            </span>
            <span className="rp-top3-pct rp-mono">{top3Percent(p.inTop3, p.total)}%</span>
            <Chip d={delta(p.average, p.previous, (n) => num(n, 1), true)} />
          </li>
        ))}
      </ul>
    );
  }
  if (s.id === "rankTracking" && d.rankTracking) {
    return (
      <>
        <p className="rp-number">{s.destaque ?? "—"}</p>
        <p className="rp-sub-num">{t("ui.rankAverage")}</p>
        <ul className="rp-ranks">
          {d.rankTracking.keywords.map((k) => {
            const r = k.latest;
            const p = k.previous;
            return (
              <li key={k.keyword} data-rank-keyword="">
                <b className="rp-rank-word">{k.keyword}</b>
                {r ? (
                  <>
                    <dl className="rp-rank-metrics">
                      <div>
                        <dt>{t("ui.arp")}</dt>
                        <dd className="rp-mono">
                          {r.arp === null ? "—" : num(r.arp, 1)} <Chip d={r.arp === null ? null : delta(r.arp, p?.arp, (n) => num(n, 1), true)} />
                        </dd>
                      </div>
                      <div>
                        <dt>{t("ui.atrp")}</dt>
                        <dd className="rp-mono">
                          {num(r.atrp, 1)} <Chip d={delta(r.atrp, p?.atrp, (n) => num(n, 1), true)} />
                        </dd>
                      </div>
                      <div>
                        <dt>{t("ui.solv")}</dt>
                        <dd className="rp-mono">
                          {num(r.solv)}% <Chip d={delta(r.solv, p?.solv, (n) => num(n))} />
                        </dd>
                      </div>
                    </dl>
                    <p className="rp-rank-note">
                      {r.best === null ? t("rankPinsNone", { total: r.total, depth: r.depth }) : t("rankPins", { best: r.best, worst: r.worst ?? r.best, missing: r.missing, total: r.total, depth: r.depth })}{" "}
                      {p ? t("ui.rankSince", { date: shortDate(p.readAt, lang) }) : t("rankNoPrevious")}
                    </p>
                  </>
                ) : (
                  <p className="rp-rank-note">{t("ui.rankNoRun")}</p>
                )}
              </li>
            );
          })}
        </ul>
      </>
    );
  }
  if (s.id === "insights" && d.insights) {
    const i = d.insights;
    return (
      <>
        <p className="rp-number">{num(i.views)}</p>
        <Bar
          parts={[
            { rotulo: t("ui.search"), valor: i.search, className: "rp-c1", texto: num(i.search) },
            { rotulo: t("ui.maps"), valor: i.maps, className: "rp-c2", texto: num(i.maps) },
          ]}
        />
        <dl className="rp-actions">
          {(
            [
              ["calls", i.calls],
              ["directions", i.routes],
              ["website", i.site],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt>{t(`ui.${k}`)}</dt>
              <dd className="rp-mono">{num(v)}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }
  if (s.id === "visaoIa" && d.aiOverview) {
    const v = d.aiOverview;
    return (
      <>
        <p className="rp-number">
          {num(v.cited)}
          <span className="rp-kpi-suffix">/{num(v.checked)}</span>
        </p>
        <p className="rp-sub-num">{t("ui.aiCitedOf")}</p>
        <div className="rp-bar" aria-hidden="true">
          <span className="rp-c1" style={{ flexGrow: v.cited }} />
          <span className="rp-c0" style={{ flexGrow: Math.max(0, v.checked - v.cited) }} />
        </div>
      </>
    );
  }
  if (s.destaque) return <p className="rp-number">{s.destaque}</p>;
  if (!s.semNumero)
    return (
      <p className="rp-number" data-empty="">
        —
      </p>
    );
  return null;
}

type SharedSectionsProps = { cards: Section[]; d: ReportData; num: (n: number, houses?: number) => string; t: Translate; language: ReportLanguage };

export function SharedSections({ cards, d, num, t, language }: SharedSectionsProps) {
  return (
    <div className="rp-grid">
      {cards.map((s) => (
        <Card key={s.id} s={s} skip={s.id === "insights" && d.insights ? 2 : s.id === "rankTracking" ? Math.max(0, s.linhas.length - 1) : 0}>
          {sectionBody(s, d, num, t, language)}
        </Card>
      ))}
    </div>
  );
}
