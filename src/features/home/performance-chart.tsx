"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, type PointerEvent } from "react";

import type { Metric, MetricSeries } from "./dashboard-model";

type Props = { metrics: MetricSeries[]; dates: string[]; previousDates: string[]; range: string; previousRange: string };

const WIDTH = 1000;
const HEIGHT = 200;
const TOP = 8;

function ceilingOf(max: number): number {
  if (max <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(max));
  return ([1, 1.2, 1.6, 2, 2.4, 3.2, 4, 6, 8].find((step) => step * power >= max) ?? 10) * power;
}

function Change({ value }: { value: number | null }) {
  const t = useTranslations("app.dashboard");
  const locale = useLocale();
  if (value === null) return null;
  const direction = value > 0 ? "up" : value < 0 ? "down" : "same";
  const text = `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toLocaleString(locale)}%`;
  return (
    <span className="db-change" data-direction={direction} title={t("versusBefore")}>
      {text}
      <span className="cx-only-reader"> {t("versusBefore")}</span>
    </span>
  );
}

export function PerformanceChart({ metrics, dates, previousDates, range, previousRange }: Props) {
  const t = useTranslations("app.dashboard");
  const locale = useLocale();
  const [chosen, setChosen] = useState<Metric>("views");
  const [active, setActive] = useState<number | null>(null);
  const series = metrics.find((item) => item.metric === chosen) ?? metrics[0]!;
  const n = (value: number) => value.toLocaleString(locale);
  const last = dates.length - 1;
  const ceiling = ceilingOf(Math.max(...series.days, ...(series.previousDays ?? [])));
  const xOf = (index: number) => (index / last) * WIDTH;
  const yOf = (value: number) => HEIGHT - (value / ceiling) * (HEIGHT - TOP);
  const line = (values: readonly number[]) => values.map((value, index) => `${index ? "L" : "M"}${xOf(index).toFixed(1)},${yOf(value).toFixed(1)}`).join(" ");
  const levels = [ceiling, ceiling / 2, 0];
  const ticks = [0, Math.round(last / 3), Math.round((last * 2) / 3), last];
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last))));
  };
  return (
    <>
      <div className="db-metrics" role="group" aria-label={t("performanceTitle")}>
        {metrics.map((item) => (
          <button key={item.metric} type="button" className="db-metric" aria-pressed={item.metric === series.metric} onClick={() => setChosen(item.metric)}>
            <span className="db-metric-name">{t(`metric.${item.metric}`)}</span>
            <span className="db-metric-line">
              <span className="db-metric-number">{n(item.now)}</span>
              <Change value={item.change} />
            </span>
          </button>
        ))}
      </div>
      <figure className="db-chart">
        <div className="db-chart-body">
          <div className="db-chart-scale" aria-hidden="true">
            {levels.map((level) => (
              <span key={level} style={{ top: `${(yOf(level) / HEIGHT) * 100}%` }}>
                {n(level)}
              </span>
            ))}
          </div>
          <div className="db-plot" onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setActive(null)}>
            <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={t("chartAria", { metric: t(`metric.${series.metric}`), total: n(series.now), range })}>
              {levels.map((level) => (
                <line key={level} x1="0" x2={WIDTH} y1={yOf(level)} y2={yOf(level)} className="db-chart-rule" vectorEffect="non-scaling-stroke" />
              ))}
              <path d={`${line(series.days)} L${WIDTH},${HEIGHT} L0,${HEIGHT} Z`} className="db-chart-area" />
              {series.previousDays ? <path d={line(series.previousDays)} className="db-chart-before" vectorEffect="non-scaling-stroke" /> : null}
              <path d={line(series.days)} className="db-chart-now" vectorEffect="non-scaling-stroke" />
            </svg>
            {active === null ? null : (
              <>
                <span className="db-cursor" style={{ left: `${(active / last) * 100}%` }} aria-hidden="true" />
                <span className="db-cursor-dot" style={{ left: `${(active / last) * 100}%`, top: `${(yOf(series.days[active]!) / HEIGHT) * 100}%` }} aria-hidden="true" />
                <div className="db-tip" data-side={active > last / 2 ? "left" : "right"} style={{ left: `${(active / last) * 100}%` }}>
                  <span>
                    <strong>{n(series.days[active]!)}</strong> {dates[active]}
                  </span>
                  {series.previousDays ? (
                    <span className="db-tip-before">
                      <strong>{n(series.previousDays[active]!)}</strong> {previousDates[active]}
                    </span>
                  ) : null}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="db-chart-dates" aria-hidden="true">
          {ticks.map((index) => (
            <span key={index} style={{ left: `${(index / last) * 100}%` }} data-edge={index === 0 ? "start" : index === last ? "end" : undefined}>
              {dates[index]}
            </span>
          ))}
        </div>
        <figcaption className="db-chart-legend">
          <span>
            <i data-line="now" aria-hidden="true" />
            {range}
          </span>
          {series.previousDays ? (
            <span>
              <i data-line="before" aria-hidden="true" />
              {previousRange}
            </span>
          ) : null}
        </figcaption>
      </figure>
    </>
  );
}
