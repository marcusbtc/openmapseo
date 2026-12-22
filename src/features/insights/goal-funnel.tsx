import type { Totals } from "@/platform/google-business/performance-api";

import { GOALS, hrefInsights, type Meta } from "./insights-filters";
import type { InsightsView } from "./insights-view";
import { MenuInsights } from "./menu";
import { Variation } from "./variation";

const META_FIELD: Record<Meta, keyof Totals> = { calls: "ligacoes", directions: "rotas", website: "site", bookings: "reservas" };
const INTENT: readonly Meta[] = ["calls", "directions", "bookings"];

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

export function GoalFunnel({ view, meta }: { view: InsightsView; meta: Meta }) {
  const { t, i, idioma, n, compare } = view;
  const field = META_FIELD[meta];
  const withIntent = INTENT.includes(meta);
  const stages = [
    { chave: "vistas", rotulo: t("stageViews"), valor: i.atual.vistas },
    { chave: "acoes", rotulo: t("stageActed"), valor: i.atual.acoes },
    ...(withIntent ? [{ chave: "intencao", rotulo: t("stageIntent"), valor: i.atual.ligacoes + i.atual.rotas + i.atual.reservas }] : []),
    { chave: "meta", rotulo: t("stageGoal", { goal: meta }), valor: i.atual[field] },
  ];

  return (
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
  );
}
