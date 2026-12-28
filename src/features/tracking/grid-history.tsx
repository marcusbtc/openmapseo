import { gridChange, type GridHistoryPoint } from "@/features/tracking/model";
import { RANK_OUTSIDE, top3Percent } from "@/features/grid/model";

import type { Translate } from "./copy";
import { dateFormatter } from "@/platform/i18n/dates";
import Link from "@/ui/app/link";
import { TableScroll } from "@/ui/app/table-scroll";

function shortDay(data: Date, locale: string): string {
  return dateFormatter(locale, { day: "numeric", month: "short" }).format(data);
}

function Chart({ points, locale, aria, width, className }: { points: readonly GridHistoryPoint[]; locale: string; aria: string; width: number; className: string }) {
  const height = 160;
  const mx = 30;
  const top = 14;
  const base = height - 22;
  const crop = points.slice(-26);
  const format = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const t0 = crop[0].readAt.getTime();
  const t1 = crop[crop.length - 1].readAt.getTime();
  const x = (p: GridHistoryPoint) => (t1 === t0 ? (width + mx) / 2 : mx + ((p.readAt.getTime() - t0) / (t1 - t0)) * (width - mx - 14));
  const y = (rank: number) => top + ((Math.min(Math.max(rank, 1), RANK_OUTSIDE) - 1) / (RANK_OUTSIDE - 1)) * (base - top);
  const row = crop.map((p) => `${x(p).toFixed(1)},${y(p.nearAverage).toFixed(1)}`).join(" ");
  const fit = crop.length <= (width < 400 ? 4 : 6);
  const dates = fit ? crop.map((_, i) => i) : crop.length > 1 ? [0, crop.length - 1] : [0];
  const anchor = (i: number) => (crop.length === 1 ? "middle" : i === 0 ? "start" : i === crop.length - 1 ? "end" : "middle");
  return (
    <svg className={`tracking-chart ${className}`} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={aria}>
      {[1, 10, 20].map((v) => (
        <g key={v}>
          <line x1={mx} x2={width - 6} y1={y(v)} y2={y(v)} className="tracking-line-grid" />
          <text x={mx - 6} y={y(v) + 4} textAnchor="end" className="tracking-axis">
            {v}
          </text>
        </g>
      ))}
      {crop.length > 1 ? <polyline points={row} className="tracking-line" fill="none" /> : null}
      {crop.map((p, i) => (
        <circle key={p.readAt.getTime()} cx={x(p)} cy={y(p.nearAverage)} r={i === crop.length - 1 ? 5 : 4} className={i === crop.length - 1 ? "tracking-dot tracking-dot--current" : "tracking-dot"}>
          <title>{`${shortDay(p.readAt, locale)}: ${format.format(p.nearAverage)}`}</title>
        </circle>
      ))}
      {dates.map((i) => (
        <text key={crop[i].readAt.getTime()} x={x(crop[i])} y={height - 4} textAnchor={anchor(i)} className="tracking-axis">
          {shortDay(crop[i].readAt, locale)}
        </text>
      ))}
    </svg>
  );
}

export function GridHistory({
  points,
  keyword,
  others,
  t,
  locale,
}: {
  points: readonly GridHistoryPoint[];
  keyword: string;
  others: ReadonlyArray<{ keyword: string; size: number }>;
  t: Translate;
  locale: string;
}) {
  const oneDecimal = new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const change = gridChange(points);
  const hasSample = points.some((p) => p.source === "exemplo");
  const latestItems = [...points].reverse().slice(0, 8);
  return (
    <div className="tracking-history" data-tracking="grid-history">
      {change && points[0] ? (
        <p className="tracking-delta" data-tone={change.nearbyAverage > 0.05 ? "up" : change.nearbyAverage < -0.05 ? "down" : undefined}>
          {Math.abs(change.nearbyAverage) < 0.05
            ? t("historyChangeNone", { date: shortDay(points[0].readAt, locale) })
            : t(change.nearbyAverage > 0 ? "historyBetter" : "historyWorse", { delta: oneDecimal.format(Math.abs(change.nearbyAverage)), date: shortDay(points[0].readAt, locale) })}
        </p>
      ) : null}
      <p className="oml-s">{t("historyLede", { keyword })}</p>
      {points.length === 0 ? (
        <p className="oml-s">{t("historyEmpty", { keyword })}</p>
      ) : (
        <>
          <Chart points={points} locale={locale} aria={t("historyAria", { keyword })} width={560} className="tracking-chart--wide" />
          <Chart points={points} locale={locale} aria={t("historyAria", { keyword })} width={330} className="tracking-chart--narrow" />
          <TableScroll label={t("historyTitle")}>
            <table className="oml-t tracking-table">
              <thead>
                <tr>
                  <th scope="col">{t("colDate")}</th>
                  <th scope="col">{t("colNearby")}</th>
                  <th scope="col">{t("colArp")}</th>
                  <th scope="col">{t("colAtrp")}</th>
                  <th scope="col">{t("colSolv")}</th>
                  <th scope="col">{t("colSource")}</th>
                </tr>
              </thead>
              <tbody>
                {latestItems.map((p) => (
                  <tr key={p.readAt.getTime()}>
                    <td className="oml-mono">{shortDay(p.readAt, locale)}</td>
                    <td className="oml-mono">{oneDecimal.format(p.nearAverage)}</td>
                    <td className="oml-mono">{p.metrics?.arp == null ? t("metricNone") : oneDecimal.format(p.metrics.arp)}</td>
                    <td className="oml-mono">{oneDecimal.format(p.metrics?.atrp ?? p.average)}</td>
                    <td className="oml-mono">{p.metrics?.solv ?? top3Percent(p.inTop3, p.total)}%</td>
                    <td>{p.source === "exemplo" ? <span className="oml-tag">{t("sourceExample")}</span> : t("sourceReal")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </>
      )}
      {others.length ? (
        <nav className="tracking-keywords" aria-label={t("otherKeywords")}>
          <span className="oml-s">{t("otherKeywords")}</span>
          {others.map((o) => (
            <Link key={o.keyword} className="oml-chip tracking-also" href={`/app/grid?n=${o.size}&q=${encodeURIComponent(o.keyword)}`}>
              {o.keyword}
            </Link>
          ))}
        </nav>
      ) : null}
      {hasSample ? <p className="oml-s">{t("exampleNote")}</p> : null}
    </div>
  );
}
