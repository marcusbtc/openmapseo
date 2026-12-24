import { useCallback, useState } from "react";

import { BusinessPin } from "@/features/grid/plan/business-pin";
import { GoogleSegmentMap } from "@/features/pre-analysis/google-segment-map";
import type { GoogleMapAccess } from "@/features/pre-analysis/google-maps";
import type { SegmentVista } from "@/features/pre-analysis/segment-view";

type Translate = (key: string, values?: Record<string, string | number>) => string;
type SegmentMapVista = NonNullable<SegmentVista["map"]>;

function TileMap({ map, t }: { map: SegmentMapVista; t: Translate }) {
  const { mosaic, places } = map;
  return (
    <div className="gr-map" role="group" aria-label={t("report.segment.mapLabel")} style={{ aspectRatio: `${mosaic.width} / ${mosaic.height}` }}>
      <div className="gr-tiles" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${mosaic.columns}, 1fr)`, gridTemplateRows: `repeat(${mosaic.linhas}, 1fr)` }}>
        {mosaic.tiles.map((tile) => (
          <img key={`${tile.x}-${tile.y}`} alt="" src={tile.url} width={256} height={256} />
        ))}
      </div>
      {places.map((place, index) => {
        const at = { left: `${place.left}%`, top: `${place.topo}%` };
        return place.own ? (
          <span key={index} className="gr-plan-pin" role="img" aria-label={`${t("report.segment.own")}: ${place.name}`} title={place.name} style={at}>
            <BusinessPin />
          </span>
        ) : (
          <span key={index} className="cx-pre-mark" style={at}>
            <span className="cx-pre-heat" aria-hidden="true" />
            <span className="cx-pre-place" role="img" aria-label={place.name} title={place.name} />
          </span>
        );
      })}
    </div>
  );
}

function SegmentMap({ map, googleMap, t }: { map: SegmentMapVista; googleMap: GoogleMapAccess | null; t: Translate }) {
  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);
  const google = failed ? null : googleMap;
  return (
    <div className="gr-map-frame">
      {google ? (
        <GoogleSegmentMap mapsKey={google.key} language={google.language} places={map.places} label={t("report.segment.mapLabel")} ownLabel={t("report.segment.own")} onFail={onFail} />
      ) : (
        <TileMap map={map} t={t} />
      )}
      <ul className="cx-pre-legend oml-s">
        <li>
          <i data-own="true" aria-hidden="true" />
          {t("report.segment.own")}
        </li>
        <li>
          <i aria-hidden="true" />
          {t("report.segment.others")}
        </li>
        {google ? null : (
          <li>
            {t("report.segment.mapCredit")} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
          </li>
        )}
      </ul>
    </div>
  );
}

export function SegmentBlock({ segment, googleMap, t }: { segment: SegmentVista; googleMap: GoogleMapAccess | null; t: Translate }) {
  return (
    <div className="cx-pre-segment">
      <div className="cx-pre-segment-head">
        <h3 className="oml-h2">{t("report.segment.title")}</h3>
        <p className="oml-s">{segment.summary}</p>
      </div>
      <div className="cx-pre-region" data-map={segment.map ? "" : undefined}>
        {segment.map ? <SegmentMap map={segment.map} googleMap={googleMap} t={t} /> : null}
        <div className="cx-pre-ranking">
          <h4 className="oml-h3">{t("report.segment.topTitle")}</h4>
          <ol className="cx-pre-top">
            {segment.top.map((place) => (
              <li key={place.position} data-own={place.own ? "true" : undefined}>
                <span className="oml-s">{place.position}</span>
                <span className="cx-pre-top-name" title={place.name}>{place.name}</span>
                <span className="oml-s">{place.reviews}</span>
                <span className="cx-pre-top-rail" aria-hidden="true">
                  <i style={{ width: `${place.share}%` }} />
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <div className="cx-pre-segment-head">
        <h4 className="oml-h3">{t("report.segment.barsTitle")}</h4>
        <p className="oml-s">
          {segment.barsLabel}. {segment.average}.
        </p>
      </div>
      <div className="cx-pre-bars" role="img" aria-label={`${segment.barsLabel}. ${segment.average}.`}>
        {segment.bars.map((place) => (
          <i key={place.position} data-own={place.own ? "true" : undefined} style={{ height: `${place.share}%` }} title={`${place.name}: ${place.reviews}`} />
        ))}
        <span className="cx-pre-bars-average" style={{ bottom: `${segment.averageShare}%` }} />
      </div>
    </div>
  );
}
