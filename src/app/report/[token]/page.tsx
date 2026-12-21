import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";

import { contrast } from "@/ui/accessible-color";
import { top3Percent } from "@/features/grid/model";
import { textColor } from "@/features/reports/brand-base";
import { shortDate, monthName, nextPeriod, type ReportLanguage } from "@/features/reports/report-period";
import { sections, type Section, type Translate } from "@/features/reports/report-sections";
import type { ReportData } from "@/features/reports/report-data";
import { markOpened } from "@/features/reports/monthly-store";
import { reportTranslator } from "@/features/reports/copy";

import { reportByToken } from "@/features/reports/load-shared";
import { reportUnlocked } from "@/features/reports/lock-server";
import { ReportLock } from "@/features/reports/report-lock";
import { BrandMark } from "@/features/reports/brand-mark";

import "@/features/reports/shared-report.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<{ v?: string | string[] }> };

const NAVY = "#092742";
const LIME = "#D1E231";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const finding = await reportByToken((await params).token);
  if (!finding) return { title: { absolute: "404" }, robots: { index: false, follow: false } };
  const t = reportTranslator(finding.idioma);
  const open = await reportUnlocked(finding.rel);
  const title = open ? `${t("title")}: ${finding.dados.client.name} · ${finding.marca.name}` : `${t("title")} · ${finding.marca.name}`;
  return {
    title: { absolute: title },
    description: t("title"),
    openGraph: { title, siteName: finding.marca.name },
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

function band(rank: number): "r1" | "r2" | "r3" | "r4" {
  if (rank <= 3) return "r1";
  if (rank <= 10) return "r2";
  if (rank <= 15) return "r3";
  return "r4";
}

type Delta = { texto: string; bom: boolean | null };

function delta(current: number, before: number | null | undefined, fmt: (n: number) => string, bestLowest = false): Delta | null {
  if (before === null || before === undefined) return null;
  const d = Math.round((current - before) * 10) / 10;
  if (d === 0) return { texto: "=", bom: null };
  const improved = bestLowest ? d < 0 : d > 0;
  return { texto: `${improved ? "+" : "-"}${fmt(Math.abs(d))}`, bom: improved };
}

function pct(current: number, before: number | undefined): Delta | null {
  if (!before) return null;
  const v = Math.round(((current - before) / before) * 100);
  if (v === 0) return { texto: "=", bom: null };
  return { texto: `${v > 0 ? "+" : "-"}${Math.abs(v)}%`, bom: v > 0 };
}

function Chip({ d }: { d: Delta | null }) {
  if (!d) return null;
  return (
    <span className="rp-delta" data-tone={d.bom === null ? "neutral" : d.bom ? "good" : "bad"}>
      {d.texto}
    </span>
  );
}

function Kpi({ rotulo, valor, sufixo, nota, d, vazio }: { rotulo: string; valor: string | null; sufixo?: string; nota: string; d?: Delta | null; vazio: string }) {
  return (
    <div className="rp-kpi">
      <div className="rp-kpi-top">
        <p className="rp-kpi-label">{rotulo}</p>
        <Chip d={d ?? null} />
      </div>
      {valor === null ? (
        <p className="rp-kpi-value" data-empty="">
          <span aria-hidden="true">—</span>
          <span className="rp-reader-only">{vazio}</span>
        </p>
      ) : (
        <p className="rp-kpi-value">
          {valor}
          {sufixo ? <span className="rp-kpi-suffix">{sufixo}</span> : null}
        </p>
      )}
      <p className="rp-kpi-note">{valor === null ? vazio : nota}</p>
    </div>
  );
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

function monthInPhrase(period: string, language: ReportLanguage): string {
  const m = monthName(period, language);
  return language === "en" ? m : m.charAt(0).toLowerCase() + m.slice(1);
}

export default async function ClientReportPage({ params, searchParams }: Props) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const finding = await reportByToken(token);
  if (!finding) notFound();
  const { rel, dados: d, idioma, marca } = finding;
  const t = reportTranslator(idioma);
  if (!(await reportUnlocked(rel))) {
    const accent = marca.color;
    const lockStyle = { "--rp-accent": accent, "--rp-about-accent": textColor(accent), "--rp-accent-navy": contrast(accent, NAVY) >= 3 ? accent : LIME } as CSSProperties;
    return (
      <main className="rp rp-locked" style={lockStyle} lang={idioma as ReportLanguage}>
        <header className="rp-top">
          <nav className="rp-nav">
            <BrandMark brand={marca} />
          </nav>
        </header>
        <div className="rp-body">
          <ReportLock
            token={token}
            texts={{ title: t("lock.title"), lede: t("lock.lede"), label: t("lock.label"), submit: t("lock.submit"), checking: t("lock.checking"), wrong: t("lock.wrong"), throttled: t("lock.throttled") }}
          />
          {marca.showProduct ? <p className="rp-lock-credit">{t("madeWith")}</p> : null}
        </div>
      </main>
    );
  }
  if (sp.v !== "app") await markOpened(rel.id, rel.openedAt !== null).catch(() => undefined);

  const month = monthName(d.period, idioma);
  const num = (n: number, houses = 0) => n.toLocaleString(idioma, { minimumFractionDigits: houses, maximumFractionDigits: houses });
  const accent = marca.color;
  const accentOnNavy = contrast(accent, NAVY) >= 3 ? accent : LIME;
  const style = { "--rp-accent": accent, "--rp-about-accent": textColor(accent), "--rp-accent-navy": accentOnNavy } as CSSProperties;
  const sub = [d.client.category, d.client.city].filter(Boolean).join(" · ");

  const all = sections(d, t, idioma);
  const plan = all.find((s) => s.id === "plano");
  const cards = all.filter((s) => s.id !== "plano");
  const first = d.grid?.keywords[0];

  return (
    <main className="rp" style={style} lang={idioma as ReportLanguage}>
      <header className="rp-top">
        <nav className="rp-nav">
          <BrandMark brand={marca} />
          <a className="rp-pdf" href={`/report/${encodeURIComponent(token)}/pdf`}>
            {t("downloadPdf")}
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 2v8m0 0 3.5-3.5M8 10 4.5 6.5M3 13h10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </a>
        </nav>

        <div className="rp-hero">
          <p className="rp-badge">
            <span>{t("title")}</span>
            {d.partial ? t("periodPartial", { month }) : t("period", { month })}
          </p>
          <h1 className="rp-title">{d.client.name}</h1>
          {sub ? <p className="rp-sub">{sub}</p> : null}
        </div>

        <section className="rp-kpis" aria-label={t("ui.summary")}>
          <Kpi
            rotulo={t("ui.kpiHealth")}
            valor={d.health ? num(d.health.score) : null}
            nota={t("ui.kpiHealthNote")}
            d={d.health ? delta(d.health.score, d.health.previous, (n) => num(n)) : null}
            vazio={t("ui.kpiNone")}
          />
          <Kpi
            rotulo={t("ui.kpiRank")}
            valor={first ? num(first.average, 1) : null}
            nota={first ? t("ui.kpiRankNote", { keyword: first.keyword }) : ""}
            d={first ? delta(first.average, first.previous, (n) => num(n, 1), true) : null}
            vazio={t("ui.kpiNone")}
          />
          <Kpi
            rotulo={t("ui.kpiViews")}
            valor={d.insights ? num(d.insights.views) : null}
            nota={t("ui.kpiViewsNote")}
            d={d.insights ? pct(d.insights.views, d.insights.previous?.views) : null}
            vazio={t("ui.kpiNone")}
          />
          <Kpi
            rotulo={t("ui.kpiRating")}
            valor={d.reviews?.rating != null ? num(d.reviews.rating, 1) : null}
            sufixo="/5"
            nota={d.reviews?.total != null ? t("ui.kpiRatingNote", { n: d.reviews.total }) : ""}
            vazio={t("ui.kpiNone")}
          />
        </section>
      </header>

      <div className="rp-body">
        {plan ? (
          <section className="rp-plan" aria-labelledby="rp-plano">
            <p className="rp-plan-k">{t("ui.planKicker")}</p>
            <h2 id="rp-plano" className="rp-plan-h">
              {t("ui.planLead", { month: monthInPhrase(nextPeriod(d.period), idioma) })}
            </h2>
            <ol className="rp-steps">
              {plan.linhas.map((l, i) => (
                <li key={i}>
                  <span className="rp-step-n rp-mono">{i + 1}</span>
                  <span>{l}</span>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <h2 className="rp-section-title">{t("ui.details")}</h2>
        <div className="rp-grid">
          {cards.map((s) => (
            <Card key={s.id} s={s} skip={s.id === "insights" && d.insights ? 2 : s.id === "rankTracking" ? Math.max(0, s.linhas.length - 1) : 0}>
              {sectionBody(s, d, num, t, idioma)}
            </Card>
          ))}
        </div>

        <footer className="rp-footer">
          <p>{t("ui.preparedBy", { brand: marca.name })}</p>
          <p>{t("footer", { date: shortDate(d.generatedAt, idioma) })}</p>
          {marca.footer ? <p>{marca.footer}</p> : null}
          {marca.showProduct ? <p>{t("madeWith")}</p> : null}
        </footer>
      </div>
    </main>
  );
}
