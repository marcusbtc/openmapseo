"use client";

import { ArrowDown, ArrowUp, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { RANK_BAND_ATTR, type RankBand } from "@/features/grid/model";

import type { MapPin } from "./dashboard-model";
import { HeroAction } from "./hero-action";
import { MapStage } from "./map-stage";
import type { StageView } from "./street-map";

export type RankReadingView = { id: string; day: string; percent: string; pins: MapPin[]; bands: Record<RankBand, number>; note: string; direction: "up" | "down" | "same" };
export type RankMapView = { keyword: string; stage: StageView; readings: RankReadingView[]; next: { text: string; action: string; href: string } | null };

const BANDS: readonly RankBand[] = ["topo", "meio", "fundo", "fora"];
const ARROWS = { up: ArrowUp, down: ArrowDown, same: null } as const;

function Keyword({ maps, chosen, onChoose }: { maps: RankMapView[]; chosen: number; onChoose: (index: number) => void }) {
  const t = useTranslations("app.dashboard");
  if (maps.length === 1)
    return (
      <p className="db-search">
        <span className="db-quiet">{t("searchLabel")}</span>
        <strong>{maps[0]!.keyword}</strong>
      </p>
    );
  return (
    <label className="db-search">
      <span className="db-quiet">{t("searchLabel")}</span>
      <span className="db-box">
        <select className="oml-in oml-in-navy" value={chosen} onChange={(event) => onChoose(Number(event.target.value))}>
          {maps.map((map, index) => (
            <option key={map.keyword} value={index}>
              {map.keyword}
            </option>
          ))}
        </select>
        <ChevronDown size={16} strokeWidth={1.75} aria-hidden="true" />
      </span>
    </label>
  );
}

export function RankMap({ maps }: { maps: RankMapView[] }) {
  const t = useTranslations("app.dashboard");
  const [chosen, setChosen] = useState({ map: 0, reading: 0 });
  const map = maps[chosen.map] ?? maps[0]!;
  const reading = map.readings[chosen.reading] ?? map.readings[0]!;
  const Arrow = ARROWS[reading.direction];
  return (
    <section className="db-hero" aria-label={t("mapTitle")}>
      <MapStage stage={map.stage} pins={reading.pins} label={t("mapAria", { keyword: map.keyword, percent: reading.percent })} />
      <div className="db-panel">
        <Keyword maps={maps} chosen={maps.indexOf(map)} onChoose={(index) => setChosen({ map: index, reading: 0 })} />
        <div aria-live="polite">
          <p className="db-percent">{reading.percent}</p>
          <p className="db-percent-text">{t("mapSentence")}</p>
          <p className="db-quiet db-since" data-direction={reading.direction}>
            {Arrow ? <Arrow size={14} strokeWidth={2} aria-hidden="true" /> : null}
            {reading.note}
          </p>
        </div>
        <div className="db-split" aria-hidden="true">
          {BANDS.filter((band) => reading.bands[band]).map((band) => (
            <i key={band} data-band={RANK_BAND_ATTR[band]} style={{ flexGrow: reading.bands[band] }} />
          ))}
        </div>
        <dl className="db-legend">
          {BANDS.map((band) => (
            <div key={band} data-band={RANK_BAND_ATTR[band]}>
              <dt>{t(`band.${RANK_BAND_ATTR[band]}`)}</dt>
              <dd>{reading.bands[band]}</dd>
            </div>
          ))}
        </dl>
        {map.readings.length > 1 ? (
          <div className="db-days" role="group" aria-label={t("mapDays")}>
            {map.readings
              .map((item, index) => (
                <button key={item.id} type="button" aria-pressed={item.id === reading.id} onClick={() => setChosen({ map: maps.indexOf(map), reading: index })}>
                  {item.day}
                </button>
              ))
              .reverse()}
          </div>
        ) : null}
        {map.next ? (
          <div className="db-panel-end">
            <p className="db-quiet">{t("nextLabel")}</p>
            <p className="db-next">{map.next.text}</p>
            <HeroAction href={map.next.href}>{map.next.action}</HeroAction>
          </div>
        ) : null}
      </div>
    </section>
  );
}
