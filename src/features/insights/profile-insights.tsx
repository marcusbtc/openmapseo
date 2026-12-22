import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import {
  ORIGINS,
  partes100,
  PERIODS,
  variation,
  type Origin,
  type Insights,
  type InsightsPeriod,
  type Totals,
} from "@/platform/google-business/performance-api";
import type { InsightsState } from "@/platform/google-business/performance";
import type { InsightsWithHistory } from "@/features/insights/history-store";
import type { TermTrend } from "@/features/insights/history";

import { axisLabelWidth, axisLabels } from "./axis";
import { MenuInsights } from "./menu";


const CONNECT = "/api/app/connect/google-empresa";
type T = Awaited<ReturnType<typeof getTranslations<"app.insightsPerfil">>>;

const GOALS = ["calls", "directions", "website", "bookings"] as const;
export type Meta = (typeof GOALS)[number];
export function readMeta(v: unknown): Meta {
  return (GOALS as readonly unknown[]).includes(v) ? (v as Meta) : "calls";
}
const META_FIELD: Record<Meta, keyof Totals> = { calls: "ligacoes", directions: "rotas", website: "site", bookings: "reservas" };
const INTENT: readonly Meta[] = ["calls", "directions", "bookings"];

function hrefInsights(p: InsightsPeriod, meta: Meta) {
  const q = new URLSearchParams();
  if (p !== 30) q.set("p", String(p));
  if (meta !== "calls") q.set("meta", meta);
  const s = q.toString();
  return s ? `/app/insights?${s}` : "/app/insights";
}

const PERIOD_MONTHS: Partial<Record<InsightsPeriod, number>> = { 90: 3, 180: 6, 365: 12, 545: 18 };

export function periodLabel(t: T, p: InsightsPeriod): string {
  const months = PERIOD_MONTHS[p];
  return months ? t("lastMonths", { n: months }) : t("lastDays", { n: p });
}

export function InsightsPeriods({
  atual,
  meta,
  rotulo,
  titulo,
}: {
  atual: InsightsPeriod;
  meta: Meta;
  rotulo: (n: number) => string;
  titulo: string;
}) {
  return (
    <MenuInsights
      key={atual}
      rotulo={titulo}
      valor={rotulo(atual)}
      aria={`${titulo}: ${rotulo(atual)}`}
      items={PERIODS.map((p) => ({ href: hrefInsights(p, meta), texto: rotulo(p), atual: p === atual }))}
    />
  );
}

const pctText = (v: number, language: string) => `${Math.abs(v).toLocaleString(language, { maximumFractionDigits: 1 })}%`;

function Variation({ atual, anterior, t, idioma, shape }: { atual: number; anterior: number; t: T; idioma: string; shape: "chip" | "texto" | "acento" }) {
  const v = variation(atual, anterior);
  if (v === null) return null;
  const text = v === 0 ? t("noChange") : `${v > 0 ? "+" : "−"}${pctText(v, idioma)}`;
  const aria = v === 0 ? t("same") : t(v > 0 ? "up" : "down", { v: pctText(v, idioma) });
  const className =
    shape === "chip"
      ? "oml-chip ins-var ins-var--chip"
      : shape === "acento"
        ? "oml-chip oml-chip-m ins-var"
        : `ins-var${v === 0 ? "" : v > 0 ? " oml-ok" : " oml-bad"}`;
  return (
    <span className={className} data-tone={shape !== "texto" && v !== 0 ? (v > 0 ? "ok" : "bad") : undefined} aria-label={aria}>
      {text}
    </span>
  );
}

function niceCeiling(max: number) {
  if (max <= 0) return 3;
  const pot = 10 ** Math.floor(Math.log10(max));
  for (const m of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8]) if (m * pot >= max) return Math.max(3, m * pot);
  return Math.max(3, 10 * pot);
}

function curve(pts: Array<[number, number]>) {
  if (!pts.length) return "";
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let k = 1; k < pts.length; k += 1) {
    const [x0, y0] = pts[k - 1];
    const [x1, y1] = pts[k];
    const m = (x1 - x0) / 2;
    d += ` C${(x0 + m).toFixed(1)},${y0.toFixed(1)} ${(x1 - m).toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

function Chart({
  serie,
  rotulo,
  mapsLabel,
  searchLabel,
  fmtData,
  fmtNum,
  compact,
}: {
  serie: Insights["serie"];
  rotulo: string;
  mapsLabel: string;
  searchLabel: string;
  fmtData: (iso: string) => string;
  fmtNum: (v: number) => string;
  compact: (n: number) => string;
}) {
  if (!serie.length) return null;
  const L = 1000;
  const A = 200;
  const maps = serie.map((p) => p.origins.mapsCelular + p.origins.mapsComputador);
  const search = serie.map((p) => p.origins.buscaCelular + p.origins.buscaComputador);
  const ceiling = niceCeiling(Math.max(0, ...maps, ...search));
  const x = (ix: number) => (serie.length <= 1 ? L / 2 : (ix / (serie.length - 1)) * L);
  const y = (v: number) => A - (v / ceiling) * (A - 4);
  const row = (vals: number[]) => curve(vals.map((v, ix) => [x(ix), y(v)]));
  const area = (vals: number[]) => `${row(vals)} L${x(vals.length - 1)},${A} L${x(0)},${A} Z`;
  const levels = [0, 1, 2, 3].map((k) => (ceiling * k) / 3);
  const dates = serie.map((p) => fmtData(p.inicio));
  const ticks = axisLabels(serie.length, axisLabelWidth(dates));
  const last = serie.length - 1;
  return (
    <figure className="ins-chart">
      <div className="ins-chart-area">
        <div className="ins-chart-y" aria-hidden="true">
          {levels.map((v) => (
            <span key={v} style={{ top: `${(y(v) / A) * 100}%` }}>
              {compact(v)}
            </span>
          ))}
        </div>
        <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" role="img" aria-label={rotulo}>
          {levels.map((v) => (
            <line key={v} x1="0" x2={L} y1={y(v)} y2={y(v)} className="ins-grid" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={area(maps)} className="ins-area--maps" />
          <path d={area(search)} className="ins-area--search" />
          <path d={row(maps)} className="ins-line ins-line--maps" vectorEffect="non-scaling-stroke" />
          <path d={row(search)} className="ins-line ins-line--search" vectorEffect="non-scaling-stroke" />
          {maps.map((v, ix) => (
            <circle key={`maps-${serie[ix].inicio}`} cx={x(ix)} cy={y(v)} r="3.5" className="ins-dot ins-dot--maps" vectorEffect="non-scaling-stroke">
              <title>{`${fmtData(serie[ix].inicio)} · ${mapsLabel}: ${fmtNum(v)}`}</title>
            </circle>
          ))}
          {search.map((v, ix) => (
            <circle key={`search-${serie[ix].inicio}`} cx={x(ix)} cy={y(v)} r="3.5" className="ins-dot ins-dot--search" vectorEffect="non-scaling-stroke">
              <title>{`${fmtData(serie[ix].inicio)} · ${searchLabel}: ${fmtNum(v)}`}</title>
            </circle>
          ))}
        </svg>
      </div>
      <figcaption className="ins-chart-x" aria-hidden="true">
        {ticks.map(({ index, tiers }) => (
          <span key={index} style={{ left: `${(x(index) / L) * 100}%` }} data-axis={tiers.join(" ")} data-edge={index === 0 ? "start" : index === last ? "end" : undefined}>
            {dates[index]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

function Funnel({ etapas, aria, idioma }: { etapas: Array<{ chave: string; rotulo: string; valor: number }>; aria: string; idioma: string }) {
  const L = 1000;
  const A = 224;
  const span = 6;
  const ramp = 90;
  const n = etapas.length;
  const larg = (L - span * (n - 1)) / n;
  const top = etapas[0].valor;
  const alt = etapas.map((e) => A * Math.max(0.24, Math.sqrt(Math.min(1, e.valor / top))));
  const middle = A / 2;
  const shapes = etapas.map((_, ix) => {
    const x0 = ix * (larg + span);
    const x1 = x0 + larg;
    const h = alt[ix];
    const hoursBefore = ix === 0 ? h : alt[ix - 1];
    const xr = x0 + (ix === 0 ? 0 : ramp);
    const c = x0 + ramp / 2;
    return `M${x0} ${middle - hoursBefore / 2}C${c} ${middle - hoursBefore / 2} ${c} ${middle - h / 2} ${xr} ${middle - h / 2}L${x1} ${middle - h / 2}L${x1} ${middle + h / 2}L${xr} ${middle + h / 2}C${c} ${middle + h / 2} ${c} ${middle + hoursBefore / 2} ${x0} ${middle + hoursBefore / 2}Z`;
  });
  return (
    <div className="ins-funnel" role="img" aria-label={aria} data-stages={n}>
      <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" aria-hidden="true">
        {shapes.map((d, ix) => (
          <path key={etapas[ix].chave} d={d} className={`ins-stage--${ix === n - 1 ? "meta" : ix}`} />
        ))}
      </svg>
      {etapas.map((e, ix) => (
        <span key={e.chave} className="ins-funnel-pct" aria-hidden="true" style={{ left: `${((ix * (larg + span) + larg / 2) / L) * 100}%` }}>
          {((e.valor / top) * 100).toLocaleString(idioma, { maximumFractionDigits: 1 })}%
        </span>
      ))}
    </div>
  );
}

const ORIGIN_LABEL: Record<Origin, "searchMobile" | "searchDesktop" | "mapsMobile" | "mapsDesktop"> = {
  buscaCelular: "searchMobile",
  buscaComputador: "searchDesktop",
  mapsCelular: "mapsMobile",
  mapsComputador: "mapsDesktop",
};

const ORIGIN_ATTR: Record<Origin, string> = { buscaCelular: "search-mobile", buscaComputador: "search-desktop", mapsCelular: "maps-mobile", mapsComputador: "maps-desktop" };

const ACTIONS: Array<{ k: keyof Totals; r: "calls" | "directions" | "website" | "messages" | "bookings" }> = [
  { k: "ligacoes", r: "calls" },
  { k: "rotas", r: "directions" },
  { k: "site", r: "website" },
  { k: "mensagens", r: "messages" },
  { k: "reservas", r: "bookings" },
];

function TrendList({ title, items, t, n, idioma, tone }: { title: string; items: TermTrend[]; t: T; n: (x: number) => string; idioma: string; tone: "ok" | "bad" }) {
  return (
    <div className="oml-col">
      <h3 className="oml-h3">{title}</h3>
      {items.length ? (
        <ol className="ins-terms">
          {items.map((k) => (
            <li key={k.term} className="oml-li">
              <span className="ins-term">{k.term}</span>
              <span className={`ins-term-value oml-${tone}`}>
                {t("trendChange", { change: `${k.change > 0 ? "+" : "−"}${n(Math.abs(k.change))}`, before: n(k.before), recent: n(k.recent) })}
                {k.percent !== null ? ` · ${k.percent > 0 ? "+" : "−"}${Math.abs(k.percent).toLocaleString(idioma, { maximumFractionDigits: 1 })}%` : null}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="oml-s">{t("trendNone")}</p>
      )}
    </div>
  );
}

function Trends({ i, t, n, idioma, fmtMes }: { i: InsightsWithHistory; t: T; n: (x: number) => string; idioma: string; fmtMes: (am: string) => string }) {
  const tr = i.trends;
  return (
    <section className="oml-card" aria-labelledby="ins-trends" data-insights="trends">
      <div className="oml-sp ins-head">
        <h2 id="ins-trends" className="oml-h2">
          {t("trendsTitle")}
        </h2>
        <p className="oml-s">{t("trendsRange", { recent: `${fmtMes(tr.recent.from)} – ${fmtMes(tr.recent.to)}`, before: `${fmtMes(tr.before.from)} – ${fmtMes(tr.before.to)}` })}</p>
      </div>
      {tr.ready ? (
        <div className="oml-g2 oml-g-stack">
          <TrendList title={t("rising")} items={tr.rising} t={t} n={n} idioma={idioma} tone="ok" />
          <TrendList title={t("falling")} items={tr.falling} t={t} n={n} idioma={idioma} tone="bad" />
        </div>
      ) : (
        <p className="oml-s">{t("trendsWaiting", { n: tr.missing })}</p>
      )}
      <p className="oml-s">{t("trendsHint")}</p>
    </section>
  );
}

function Connected({ local, i, meta, t, idioma }: { local: string; i: InsightsWithHistory; meta: Meta; t: T; idioma: string }) {
  const nf = new Intl.NumberFormat(idioma);
  const n = (x: number) => nf.format(x);
  const cf = new Intl.NumberFormat(idioma, { notation: "compact", maximumFractionDigits: 1 });
  const df = new Intl.DateTimeFormat(idioma, { day: "numeric", month: "short", timeZone: "UTC" });
  const fmtData = (iso: string) => df.format(new Date(`${iso}T00:00:00Z`));
  const mf = new Intl.DateTimeFormat(idioma, { month: "short", year: "numeric", timeZone: "UTC" });
  const fmtMes = (am: string) => mf.format(new Date(`${am}-01T00:00:00Z`));
  const perHundred = i.atual.vistas ? Math.round((i.atual.acoes / i.atual.vistas) * 1000) / 10 : null;
  const months = i.termMonths.de === i.termMonths.ate ? fmtMes(i.termMonths.de) : `${fmtMes(i.termMonths.de)} – ${fmtMes(i.termMonths.ate)}`;
  const pct = partes100(ORIGINS.map((o) => i.atual[o]));
  const [search, maps] = partes100([i.atual.busca, i.atual.maps]);
  const [cel, pc] = partes100([i.atual.celular, i.atual.computador]);

  const compare = i.history.previousComplete;
  const day = new Intl.DateTimeFormat(idioma, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const fmtDay = (iso: string) => day.format(new Date(`${iso}T00:00:00Z`));
  const field = META_FIELD[meta];
  const withIntent = INTENT.includes(meta);
  const stages = [
    { chave: "vistas", rotulo: t("stageViews"), valor: i.atual.vistas },
    { chave: "acoes", rotulo: t("stageActed"), valor: i.atual.acoes },
    ...(withIntent ? [{ chave: "intencao", rotulo: t("stageIntent"), valor: i.atual.ligacoes + i.atual.rotas + i.atual.reservas }] : []),
    { chave: "meta", rotulo: t("stageGoal", { goal: meta }), valor: i.atual[field] },
  ];

  return (
    <div className="ins" data-insights="connected">
      <p className="oml-s">
        {t("profile", { local })} · {t("range", { from: fmtDay(i.inicio), to: fmtDay(i.fim) })}
      </p>
      <p className="oml-s" data-insights="history">
        {i.history.since ? t("historySince", { date: fmtDay(i.history.since) }) : t("historyNone")} {t("historyKeep")}
      </p>
      {i.history.complete ? null : (
        <p className="oml-notice" data-tone="warn" role="note">
          {t("historyShort", { date: fmtDay(i.history.from) })}
        </p>
      )}
      {i.history.complete && !compare ? (
        <p className="oml-notice" data-tone="warn" role="note">
          {t("historyNoCompare", { date: fmtDay(i.history.from) })}
        </p>
      ) : null}

      {i.vazio ? (
        <section className="oml-empty" data-insights-empty="">
          <h2 className="oml-h3">{t("emptyTitle")}</h2>
          <p className="oml-s">{t("empty")}</p>
        </section>
      ) : (
        <>
          <section className="oml-card" aria-labelledby="ins-vistas">
            <div className="ins-top">
              <h2 id="ins-vistas" className="ins-label-large">
                {t("views")}
              </h2>
              <div className="ins-number-line">
                <span className="oml-num oml-num-l">{n(i.atual.vistas)}</span>
                {compare ? <Variation atual={i.atual.vistas} anterior={i.anterior.vistas} t={t} idioma={idioma} shape="chip" /> : null}
              </div>
              {compare ? <p className="oml-s">{t("vsBefore", { n: n(i.anterior.vistas), days: i.dias })}</p> : null}
            </div>
            <Chart
              serie={i.serie}
              rotulo={t(i.dias === 30 ? "chartSplitDay" : i.dias <= 180 ? "chartSplitWeek" : "chartSplitTwoWeeks", { maps: n(i.atual.maps), search: n(i.atual.busca) })}
              mapsLabel={t("mapsTotal")}
              searchLabel={t("searchTotal")}
              fmtData={fmtData}
              fmtNum={n}
              compact={(v) => cf.format(v)}
            />
            <div className="ins-legend">
              <div className="oml-soft oml-compact ins-legend-item">
                <span className="ins-legend-name">
                  <i className="ins-swatch ins-swatch--maps" aria-hidden="true" />
                  {t("mapsTotal")}
                </span>
                <span className="oml-num oml-num-s">{n(i.atual.maps)}</span>
              </div>
              <div className="oml-soft oml-compact ins-legend-item">
                <span className="ins-legend-name">
                  <i className="ins-swatch ins-swatch--search" aria-hidden="true" />
                  {t("searchTotal")}
                </span>
                <span className="oml-num oml-num-s">{n(i.atual.busca)}</span>
              </div>
            </div>

            {i.atual.vistas > 0 ? (
              <div className="ins-funnel-block" role="group" aria-labelledby="ins-funil">
                <div className="oml-sp ins-head ins-head--top">
                  <div className="ins-top">
                    <h3 id="ins-funil" className="oml-s">
                      {t("funnelTitle", { goal: meta })}
                    </h3>
                    <div className="ins-number-line">
                      <span className="oml-num">{n(i.atual[field])}</span>
                      {compare ? <Variation atual={i.atual[field]} anterior={i.anterior[field]} t={t} idioma={idioma} shape="acento" /> : null}
                    </div>
                  </div>
                  <MenuInsights
                    key={meta}
                    small
                    valor={t("goal", { goal: meta })}
                    aria={t("goalAria", { goal: meta })}
                    items={GOALS.map((m) => ({ href: hrefInsights(i.dias, m), texto: t("goalOption", { goal: m }), atual: m === meta }))}
                  />
                </div>
                <Funnel etapas={stages} idioma={idioma} aria={t("funnelAria", { steps: stages.map((e) => `${e.rotulo}: ${n(e.valor)}`).join(", ") })} />
                <dl className="ins-stages">
                  {stages.map((e, ix) => (
                    <div key={e.chave} className="ins-stage-card">
                      <dt>
                        <i className={`ins-swatch ins-stage--${ix === stages.length - 1 ? "meta" : ix}`} aria-hidden="true" />
                        {e.rotulo}
                      </dt>
                      <dd className="oml-num oml-num-s">{n(e.valor)}</dd>
                    </div>
                  ))}
                </dl>
                {withIntent ? <p className="oml-s">{t("intentHint")}</p> : null}
              </div>
            ) : null}
          </section>

          <section className="ins-section" aria-labelledby="ins-acoes">
            <div className="oml-sp ins-head">
              <h2 id="ins-acoes" className="oml-h2">
                {t("actions")}
              </h2>
              {perHundred !== null ? <p className="oml-s">{t("perHundred", { n: perHundred.toLocaleString(idioma, { maximumFractionDigits: 1 }) })}</p> : null}
            </div>
            <dl className="ins-actions">
              {ACTIONS.map(({ k, r }, ix) => (
                <div key={k} className={ix === 0 ? "oml-tile ins-action-lead" : "oml-tile"}>
                  <dt className="oml-s">{t(r)}</dt>
                  <dd className="oml-num">{n(i.atual[k])}</dd>
                  {compare ? (
                    <dd className="oml-s">
                      {t("before", { n: n(i.anterior[k]) })}
                      {variation(i.atual[k], i.anterior[k]) !== null ? " · " : null}
                      <Variation atual={i.atual[k]} anterior={i.anterior[k]} t={t} idioma={idioma} shape="texto" />
                    </dd>
                  ) : null}
                </div>
              ))}
            </dl>
          </section>

          <div className="oml-g2 oml-g-stack ins-two">
            <section className="oml-card" aria-labelledby="ins-origens">
              <h2 id="ins-origens" className="oml-h2">
                {t("origins")}
              </h2>
              <table className="oml-t ins-table">
                <thead>
                  <tr>
                    <th scope="col">{t("colSource")}</th>
                    <th scope="col">{t("colViews")}</th>
                    <th scope="col">{t("colShare")}</th>
                    <th scope="col">{t("colChange")}</th>
                  </tr>
                </thead>
                <tbody>
                  {ORIGINS.map((o, ix) => (
                    <tr key={o} data-origin={ORIGIN_ATTR[o]}>
                      <th scope="row">{t(ORIGIN_LABEL[o])}</th>
                      <td>{n(i.atual[o])}</td>
                      <td>{pct[ix]}%</td>
                      <td>{compare ? <Variation atual={i.atual[o]} anterior={i.anterior[o]} t={t} idioma={idioma} shape="texto" /> : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="oml-s ins-sums">
                <span>{t("platformSplit", { a: search, b: maps })}</span>
                <span>{t("deviceSplit", { a: cel, b: pc })}</span>
              </p>
              <p className="oml-s">{t("originsHint")}</p>
            </section>

            <section className="oml-card" aria-labelledby="ins-termos">
              <div className="oml-sp ins-head">
                <h2 id="ins-termos" className="oml-h2">
                  {t("terms")}
                </h2>
                <p className="oml-s">{t("termsCount", { n: i.termos.length, months: months })}</p>
              </div>
              {i.termos.length ? (
                <ol className="ins-terms">
                  {i.termos.map((k) => (
                    <li key={k.termo} className="oml-li">
                      <span className="ins-term">{k.termo}</span>
                      <span className="ins-term-value">{k.valor !== null ? n(k.valor) : t("below", { n: n(k.below ?? 0) })}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="oml-s">{t("noTerms")}</p>
              )}
              <p className="oml-s">{t("termsHint")}</p>
            </section>
          </div>
        </>
      )}

      <Trends i={i} t={t} n={n} idioma={idioma} fmtMes={fmtMes} />

      <p className="oml-s">{t("source")}</p>
    </div>
  );
}

export async function ProfileInsights({ estado, meta = "calls" }: { estado: InsightsState; meta?: Meta }) {
  const [t, language] = await Promise.all([getTranslations("app.insightsPerfil"), getLocale()]);
  if (estado.tipo === "conectado") return <Connected local={estado.local} i={estado.insights} meta={meta} t={t} idioma={language} />;
  const retry = estado.tipo === "erro" && ["api_desligada", "limite", "indisponivel", "recusado"].includes(estado.codigo);
  const title = estado.tipo === "desconectado" ? null : estado.tipo === "caiu" ? t("droppedTitle") : t(["api_desligada", "permissao", "recusado"].includes(estado.codigo) ? "refusedTitle" : "failedTitle");
  const lede = estado.tipo === "desconectado" ? t("connectLede") : estado.tipo === "caiu" ? t("dropped") : t(`errors.${estado.codigo}` as "errors.indisponivel");
  const card = (
    <section className="oml-empty" data-insights={estado.tipo}>
      {title ? <h2 className="oml-h3">{title}</h2> : null}
      <p className="oml-p">{lede}</p>
      {estado.tipo !== "desconectado" ? <p className="oml-s">{t("profile", { local: estado.local })}</p> : null}
      {retry ? <p className="oml-s">{t(estado.codigo === "api_desligada" ? "apiHint" : "retryHint")}</p> : null}
      {retry ? (
        <Link prefetch={false} className="oml-btn2" href="/app/insights" data-insights-retry="">
          {t("retry")}
        </Link>
      ) : (
        <a className="oml-btn" href={estado.oauth ? CONNECT : "/app/connections"} data-connect-google="">
          {t("connect")}
        </a>
      )}
    </section>
  );
  return card;
}
