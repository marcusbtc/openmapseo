"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useState } from "react";

import type { RankBand } from "@/features/grid/model";
import { RANK_BAND_ATTR } from "@/features/grid/model";
import type { MapPin } from "@/features/home/dashboard-model";
import { MapStage } from "@/features/home/map-stage";
import type { StageView } from "@/features/home/street-map";

export type StoryReadingView = { percent: string; pins: MapPin[]; bands: Record<RankBand, number>; note: string; direction: "up" | "down" | "same" };
export type StoryMapView = { keyword: string; aria: string; stage: StageView; now: StoryReadingView; before: StoryReadingView | null };
export type StoryPlaceView = { keyword: string; percent: string; map: StoryMapView | null };
export type StoryMapTexts = { title: string; sentence: string; pick: string; before: string; now: string; band: Record<RankBand, string> };

const BANDS: readonly RankBand[] = ["topo", "meio", "fundo", "fora"];
const ARROWS = { up: ArrowUp, down: ArrowDown, same: null } as const;

export function StoryMap({ places, texts }: { places: StoryPlaceView[]; texts: StoryMapTexts }) {
  const drawn = places.flatMap((place) => (place.map ? [place.map] : []));
  const [chosen, setChosen] = useState({ keyword: drawn[0]!.keyword, earlier: false });
  const map = drawn.find((item) => item.keyword === chosen.keyword) ?? drawn[0]!;
  const reading = chosen.earlier && map.before ? map.before : map.now;
  const Arrow = ARROWS[reading.direction];
  return (
    <section className="db-hero cr-map" aria-label={texts.title}>
      <MapStage stage={map.stage} pins={reading.pins} label={map.aria} />
      <div className="db-panel">
        <div aria-live="polite">
          <p className="db-quiet">{map.keyword}</p>
          <p className="db-percent cr-percent">{reading.percent}</p>
          <p className="db-percent-text">{texts.sentence}</p>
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
              <dt>{texts.band[band]}</dt>
              <dd>{reading.bands[band]}</dd>
            </div>
          ))}
        </dl>
        {map.before ? (
          <div className="db-days" role="group" aria-label={`${texts.before} / ${texts.now}`}>
            {[true, false].map((earlier) => (
              <button key={String(earlier)} type="button" aria-pressed={chosen.earlier === earlier} onClick={() => setChosen({ keyword: map.keyword, earlier })}>
                {earlier ? texts.before : texts.now}
              </button>
            ))}
          </div>
        ) : null}
        {places.length > 1 ? (
          <div className="cr-picks" role="group" aria-label={texts.pick}>
            {places.map((place) =>
              place.map ? (
                <button key={place.keyword} type="button" className="cr-pick" aria-pressed={place.keyword === map.keyword} onClick={() => setChosen({ keyword: place.keyword, earlier: false })}>
                  <span>{place.keyword}</span>
                  <b>{place.percent}</b>
                </button>
              ) : (
                <p key={place.keyword} className="cr-pick">
                  <span>{place.keyword}</span>
                  <b>{place.percent}</b>
                </p>
              ),
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
