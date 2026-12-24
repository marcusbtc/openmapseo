import type { Translate } from "./types";

export type ChartPoint = { key: string; at: number; score: number; label: string; title: string; href?: string; current?: boolean };

const HEIGHT = 190;
const VALUES_SHOWN = 8;
const LEFT = 30;
const INSET = 16;
const TOP = 20;
const BASE = HEIGHT - 22;

function anchor(index: number, length: number): "start" | "middle" | "end" {
  if (length === 1) return "middle";
  if (index === 0) return "start";
  return index === length - 1 ? "end" : "middle";
}

function Dot({ point, cx, cy, t }: { point: ChartPoint; cx: number; cy: number; t: Translate }) {
  const circle = <circle cx={cx} cy={cy} r={point.current ? 5.5 : 4} className={point.current ? "health-dot health-dot--current" : "health-dot"} />;
  if (!point.href) return circle;
  return (
    <a href={point.href} className="health-dot-link" aria-label={t("history.pointLabel", { date: point.title, score: point.score })} aria-current={point.current ? "page" : undefined}>
      <circle cx={cx} cy={cy} r={12} className="health-dot-hit" />
      {circle}
    </a>
  );
}

export function ScoreLine({ points, t, width, className }: { points: readonly ChartPoint[]; t: Translate; width: number; className: string }) {
  const first = points[0].at;
  const last = points[points.length - 1].at;
  const x = (p: ChartPoint) => (last === first ? (width + LEFT) / 2 : LEFT + INSET + ((p.at - first) / (last - first)) * (width - LEFT - 2 * INSET));
  const y = (score: number) => BASE - (score / 100) * (BASE - TOP);
  const line = points.map((p) => `${x(p).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  const area = `${x(points[0]).toFixed(1)},${BASE.toFixed(1)} ${line} ${x(points[points.length - 1]).toFixed(1)},${BASE.toFixed(1)}`;
  const fit = points.length <= (width < 400 ? 4 : 6);
  const labelled = fit ? points.map((_, i) => i) : points.length > 1 ? [0, points.length - 1] : [0];
  return (
    <svg className={`health-chart ${className}`} viewBox={`0 0 ${width} ${HEIGHT}`} role="group" aria-label={t("historyAria")}>
      {[0, 50, 100].map((v) => (
        <g key={v} aria-hidden="true">
          <line x1={LEFT} x2={width - 6} y1={y(v)} y2={y(v)} className="health-grid" />
          <text x={LEFT - 6} y={y(v) + 4} textAnchor="end" className="health-axis">
            {v}
          </text>
        </g>
      ))}
      {points.length > 1 ? (
        <g aria-hidden="true">
          <polygon points={area} className="health-area" />
          <polyline points={line} className="health-line" fill="none" />
        </g>
      ) : null}
      {points.map((p) => (
        <Dot key={p.key} point={p} cx={x(p)} cy={y(p.score)} t={t} />
      ))}
      {points.length <= (width < 400 ? VALUES_SHOWN / 2 : VALUES_SHOWN)
        ? points.map((p) => (
            <text key={p.key} x={x(p)} y={y(p.score) - 11} textAnchor="middle" className="health-value" aria-hidden="true">
              {p.score}
            </text>
          ))
        : null}
      {labelled.map((i) => (
        <text key={points[i].key} x={x(points[i])} y={HEIGHT - 4} textAnchor={anchor(i, points.length)} className="health-axis" aria-hidden="true">
          {points[i].label}
        </text>
      ))}
    </svg>
  );
}

export function ScoreTable({ points, t }: { points: readonly ChartPoint[]; t: Translate }) {
  return (
    <details className="oml-fold health-points-fold" data-health="chart-table">
      <summary>{t("history.tableSummary")}</summary>
      <div className="oml-t-scroll" role="region" aria-label={t("historyAria")} tabIndex={0}>
        <table className="oml-t health-points">
          <thead>
            <tr>
              <th scope="col">{t("history.tableDate")}</th>
              <th scope="col">{t("history.tableScore")}</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((p) => (
              <tr key={p.key} aria-current={p.current ? "true" : undefined}>
                <th scope="row">{p.href ? <a href={p.href}>{p.title}</a> : p.title}</th>
                <td>{p.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
