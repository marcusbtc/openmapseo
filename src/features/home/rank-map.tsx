"use client";

import { ArrowRight, Grid3X3 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type CSSProperties } from "react";

import { RANK_BAND_ATTR, type RankBand } from "@/features/grid/model";
import Link from "@/ui/app/link";

import type { MapPin } from "./dashboard-model";

export type RankMapView = {
  id: string;
  keyword: string;
  size: number;
  pins: MapPin[];
  bands: Record<RankBand, number>;
  percent: string;
  points: string;
  nearAverage: string;
  readAgo: string;
  before: { percent: string; since: string; direction: "up" | "down" | "same" } | null;
};

const CELL = 40;
const BANDS: readonly RankBand[] = ["topo", "meio", "fundo", "fora"];

function MapField({ size, pins, label }: { size: number; pins: readonly MapPin[]; label: string }) {
  const side = size * CELL;
  const middle = side / 2;
  const rings = Array.from({ length: Math.ceil(size / 2) }, (_, index) => (index + 0.5) * CELL + CELL / 2);
  return (
    <svg className="db-map" viewBox={`0 0 ${side} ${side}`} role="img" aria-label={label}>
      {rings.map((radius) => (
        <circle key={radius} cx={middle} cy={middle} r={radius} className="db-map-ring" />
      ))}
      {pins.map(({ row, column, rank, band }) => {
        const x = column * CELL + CELL / 2;
        const y = row * CELL + CELL / 2;
        const distance = Math.hypot(x - middle, y - middle);
        return (
          <g key={`${row}-${column}`} className="db-pin" data-band={RANK_BAND_ATTR[band]} style={{ "--pin-delay": `${Math.round(distance * 1.6)}ms` } as CSSProperties}>
            {distance < 1 ? <circle cx={x} cy={y} r="19" className="db-pin-home" /> : null}
            <circle cx={x} cy={y} r="15" className="db-pin-dot" />
            <text x={x} y={y} dy="0.36em" textAnchor="middle">
              {rank ?? "–"}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

const emptyPins: MapPin[] = Array.from({ length: 49 }, (_, index) => ({ row: Math.floor(index / 7), column: index % 7, rank: null, band: "fora" }));

export function EmptyRankMap({ name }: { name: string }) {
  const t = useTranslations("app.dashboard");
  return (
    <section className="db-hero" aria-labelledby="db-map-title">
      <div className="db-hero-text">
        <h2 id="db-map-title" className="db-hero-label">
          {t("mapTitle")}
        </h2>
        <p className="db-hero-pitch">{t("mapEmpty", { name })}</p>
        <p className="db-hero-sentence">{t("mapEmptyBody")}</p>
        <div className="db-hero-actions">
          <Link className="oml-btn" href="/app/grid">
            <Grid3X3 size={15} strokeWidth={1.75} aria-hidden="true" />
            {t("mapFirstScan")}
          </Link>
        </div>
      </div>
      <div className="db-map-frame" data-quiet="" aria-hidden="true">
        <MapField size={7} pins={emptyPins} label="" />
      </div>
    </section>
  );
}

export function RankMap({ name, maps }: { name: string; maps: RankMapView[] }) {
  const t = useTranslations("app.dashboard");
  const [chosen, setChosen] = useState(maps[0]!.id);
  const map = maps.find((item) => item.id === chosen) ?? maps[0]!;
  return (
    <section className="db-hero" aria-labelledby="db-map-title">
      <div className="db-hero-text">
        <h2 id="db-map-title" className="db-hero-label">
          {t("mapTitle")}
        </h2>
        {maps.length > 1 ? (
          <div className="db-keywords" role="group" aria-label={t("mapKeywords")}>
            {maps.map((item) => (
              <button key={item.id} type="button" className="db-keyword" aria-pressed={item.id === map.id} onClick={() => setChosen(item.id)}>
                {item.keyword}
              </button>
            ))}
          </div>
        ) : null}
        <div aria-live="polite">
          <p className="db-hero-number">{map.percent}</p>
          <p className="db-hero-sentence">{t("mapSentence", { name, keyword: map.keyword })}</p>
          {map.before ? (
            <p className="db-hero-change" data-direction={map.before.direction}>
              {t("mapBefore", { percent: map.before.percent, since: map.before.since })}
            </p>
          ) : null}
        </div>
        <dl className="db-hero-facts">
          <div>
            <dt>{t("mapNear")}</dt>
            <dd>{map.nearAverage}</dd>
          </div>
          <div>
            <dt>{t("mapPoints")}</dt>
            <dd>{map.points}</dd>
          </div>
          <div>
            <dt>{t("mapRead")}</dt>
            <dd>{map.readAgo}</dd>
          </div>
        </dl>
        <Link className="db-hero-link" href={`/app/grid?leitura=${encodeURIComponent(map.id)}`}>
          {t("mapOpen")}
          <ArrowRight size={15} strokeWidth={2} aria-hidden="true" />
        </Link>
      </div>
      <div className="db-map-frame">
        <MapField key={map.id} size={map.size} pins={map.pins} label={t("mapAria", { keyword: map.keyword, percent: map.percent })} />
        <ul className="db-legend">
          {BANDS.map((band) => (
            <li key={band} data-band={RANK_BAND_ATTR[band]}>
              <i aria-hidden="true" />
              {t(`band.${RANK_BAND_ATTR[band]}`)}
              <strong>{map.bands[band]}</strong>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
