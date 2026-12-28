import type { Totals } from "@/platform/google-business/performance-api";

import { GOALS, hrefInsights, type Meta } from "./insights-filters";
import type { InsightsView } from "./insights-view";
import { MenuInsights } from "./menu";
import { Variation } from "./variation";

const META_FIELD: Record<Meta, keyof Totals> = { calls: "ligacoes", directions: "rotas", website: "site", bookings: "reservas" };
const INTENT: readonly Meta[] = ["calls", "directions", "bookings"];

function Funnel({ stages, aria, language }: { stages: Array<{ key: string; label: string; value: number }>; aria: string; language: string }) {
  const L = 1000;
  const A = 224;
  const span = 6;
  const ramp = 90;
  const n = stages.length;
  const barWidth = (L - span * (n - 1)) / n;
  const top = stages[0].value;
  const heights = stages.map((e) => A * Math.max(0.24, Math.sqrt(Math.min(1, e.value / top))));
  const middle = A / 2;
  const shapes = stages.map((_, ix) => {
    const x0 = ix * (barWidth + span);
    const x1 = x0 + barWidth;
    const h = heights[ix];
    const heightBefore = ix === 0 ? h : heights[ix - 1];
    const xr = x0 + (ix === 0 ? 0 : ramp);
    const c = x0 + ramp / 2;
    return `M${x0} ${middle - heightBefore / 2}C${c} ${middle - heightBefore / 2} ${c} ${middle - h / 2} ${xr} ${middle - h / 2}L${x1} ${middle - h / 2}L${x1} ${middle + h / 2}L${xr} ${middle + h / 2}C${c} ${middle + h / 2} ${c} ${middle + heightBefore / 2} ${x0} ${middle + heightBefore / 2}Z`;
  });
  return (
    <div className="ins-funnel" role="img" aria-label={aria} data-stages={n}>
      <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" aria-hidden="true">
        {shapes.map((d, ix) => (
          <path key={stages[ix].key} d={d} className={`ins-stage--${ix === n - 1 ? "meta" : ix}`} />
        ))}
      </svg>
      {stages.map((e, ix) => (
        <span key={e.key} className="ins-funnel-pct" aria-hidden="true" style={{ left: `${((ix * (barWidth + span) + barWidth / 2) / L) * 100}%` }}>
          {((e.value / top) * 100).toLocaleString(language, { maximumFractionDigits: 1 })}%
        </span>
      ))}
    </div>
  );
}

export function GoalFunnel({ view, meta }: { view: InsightsView; meta: Meta }) {
  const { t, i, language, n, compare } = view;
  const field = META_FIELD[meta];
  const withIntent = INTENT.includes(meta);
  const stages = [
    { key: "vistas", label: t("stageViews"), value: i.current.vistas },
    { key: "acoes", label: t("stageActed"), value: i.current.acoes },
    ...(withIntent ? [{ key: "intencao", label: t("stageIntent"), value: i.current.ligacoes + i.current.rotas + i.current.reservas }] : []),
    { key: "meta", label: t("stageGoal", { goal: meta }), value: i.current[field] },
  ];

  return (
    <div className="ins-funnel-block" role="group" aria-labelledby="ins-funil">
      <div className="oml-row oml-sp ins-head--top">
        <div className="ins-top">
          <h3 id="ins-funil" className="oml-s">
            {t("funnelTitle", { goal: meta })}
          </h3>
          <div className="ins-number-line">
            <span className="oml-num">{n(i.current[field])}</span>
            {compare ? <Variation current={i.current[field]} previous={i.previous[field]} t={t} language={language} shape="acento" /> : null}
          </div>
        </div>
        <MenuInsights
          key={meta}
          small
          value={t("goal", { goal: meta })}
          aria={t("goalAria", { goal: meta })}
          items={GOALS.map((m) => ({ href: hrefInsights(i.days, m), text: t("goalOption", { goal: m }), current: m === meta }))}
        />
      </div>
      <Funnel stages={stages} language={language} aria={t("funnelAria", { steps: stages.map((e) => `${e.label}: ${n(e.value)}`).join(", ") })} />
      <dl className="ins-stages">
        {stages.map((e, ix) => (
          <div key={e.key} className="oml-soft oml-compact ins-stage-card">
            <dt>
              <i className={`ins-swatch ins-stage--${ix === stages.length - 1 ? "meta" : ix}`} aria-hidden="true" />
              {e.label}
            </dt>
            <dd className="oml-num oml-num-s">{n(e.value)}</dd>
          </div>
        ))}
      </dl>
      {withIntent ? <p className="oml-s">{t("intentHint")}</p> : null}
    </div>
  );
}
