"use client";

import { useLocale } from "next-intl";
import { useState, type PointerEvent } from "react";

import { axisLabelWidth, axisLabels } from "./axis";

export type ChartTone = "maps" | "search" | "maps-desktop" | "search-desktop";
export type ChartSeries = { tone: ChartTone; label: string; values: number[] };

const WIDTH = 1000;
const HEIGHT = 200;
const TOP = 4;

const STEPS = [1.2, 1.5, 1.8, 2.4, 3, 4.5, 6, 7.5, 9, 12];

function niceCeiling(max: number): number {
  if (max <= 3) return 3;
  const power = 10 ** Math.floor(Math.log10(max));
  return STEPS.map((step) => Math.round(step * power * 10) / 10).find((ceiling) => ceiling >= max && ceiling % 3 === 0) ?? 12 * power;
}

function curve(points: Array<[number, number]>): string {
  return points
    .map(([x, y], index) => {
      if (index === 0) return `M${x.toFixed(1)},${y.toFixed(1)}`;
      const [beforeX, beforeY] = points[index - 1]!;
      const half = (x - beforeX) / 2;
      return `C${(beforeX + half).toFixed(1)},${beforeY.toFixed(1)} ${(x - half).toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

export function TrendChart({ series, days, label }: { series: ChartSeries[]; days: string[]; label: string }) {
  const locale = useLocale();
  const [active, setActive] = useState<number | null>(null);
  if (!days.length) return null;
  const number = new Intl.NumberFormat(locale);
  const compact = new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 });
  const date = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
  const dates = days.map((day) => date.format(new Date(`${day}T00:00:00Z`)));
  const last = days.length - 1;
  const ceiling = niceCeiling(Math.max(0, ...series.flatMap((item) => item.values)));
  const xOf = (index: number) => (last === 0 ? WIDTH / 2 : (index / last) * WIDTH);
  const yOf = (value: number) => HEIGHT - (value / ceiling) * (HEIGHT - TOP);
  const line = (values: number[]) => curve(values.map((value, index) => [xOf(index), yOf(value)]));
  const levels = [0, 1, 2, 3].map((step) => (ceiling * step) / 3);
  const left = (index: number) => `${(xOf(index) / WIDTH) * 100}%`;
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setActive(Math.max(0, Math.min(last, Math.round(((event.clientX - box.left) / box.width) * last))));
  };
  return (
    <figure className="ins-chart">
      <div className="ins-chart-area">
        <div className="ins-chart-y" aria-hidden="true">
          {levels.map((level) => (
            <span key={level} style={{ top: `${(yOf(level) / HEIGHT) * 100}%` }}>
              {compact.format(level)}
            </span>
          ))}
        </div>
        <div className="ins-plot" onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setActive(null)}>
          <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" role="img" aria-label={label}>
            {levels.map((level) => (
              <line key={level} x1="0" x2={WIDTH} y1={yOf(level)} y2={yOf(level)} className="ins-grid" vectorEffect="non-scaling-stroke" />
            ))}
            {series.map((item) => (
              <path key={item.tone} data-tone={item.tone} d={`${line(item.values)} L${xOf(last)},${HEIGHT} L${xOf(0)},${HEIGHT} Z`} className="ins-area" />
            ))}
            {series.map((item) => (
              <path key={item.tone} data-tone={item.tone} d={line(item.values)} className="ins-line" vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {active === null ? null : (
            <div aria-hidden="true">
              <span className="ins-cursor" style={{ left: left(active) }} />
              {series.map((item) => (
                <span key={item.tone} data-tone={item.tone} className="ins-cursor-dot" style={{ left: left(active), top: `${(yOf(item.values[active]!) / HEIGHT) * 100}%` }} />
              ))}
              <div className="ins-tip" data-side={active > last / 2 ? "left" : "right"} style={{ left: left(active) }}>
                <span className="ins-tip-date">{dates[active]}</span>
                {series.map((item) => (
                  <span key={item.tone} className="ins-tip-row">
                    <i data-tone={item.tone} className="ins-key" />
                    <strong>{number.format(item.values[active]!)}</strong>
                    {item.label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      <figcaption className="ins-chart-x" aria-hidden="true">
        {axisLabels(days.length, axisLabelWidth(dates)).map(({ index, tiers }) => (
          <span key={index} style={{ left: left(index) }} data-axis={tiers.join(" ")} data-edge={index === 0 ? "start" : index === last ? "end" : undefined}>
            {dates[index]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
