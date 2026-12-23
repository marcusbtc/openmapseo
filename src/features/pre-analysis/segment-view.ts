import { mosaicSlot, osmMosaic, type Mosaic } from "@/features/grid/lattice";

import type { PreAnalysisCopy } from "./copy";
import { mapPointsOf, segmentOf, topOf, type RankedPlace } from "./segment";
import type { Readings } from "./types";

type Bar = { position: number; name: string; reviews: string; share: number; own: boolean };

export type SegmentPlace = { name: string; own: boolean; left: number; topo: number; latitude: number; longitude: number };

export type SegmentVista = {
  summary: string;
  average: string;
  averageShare: number;
  barsLabel: string;
  top: Bar[];
  bars: Bar[];
  map: { mosaic: Mosaic; places: SegmentPlace[] } | null;
};

function mapVista(readings: Readings): SegmentVista["map"] {
  const points = mapPointsOf(readings);
  if (points.length === 0) return null;
  const mosaic = osmMosaic(points);
  return { mosaic, places: points.map((point) => ({ name: point.name, own: point.own, latitude: point.latitude, longitude: point.longitude, ...mosaicSlot(point, mosaic) })) };
}

export function segmentVista(readings: Readings, copy: PreAnalysisCopy): SegmentVista | null {
  const segment = segmentOf(readings);
  if (!segment) return null;
  const most = Math.max(1, segment.ranked[0].reviewCount);
  const share = (count: number) => Math.round((count / most) * 1000) / 10;
  const bar = ({ position, name, reviewCount, own }: RankedPlace): Bar => ({
    position,
    name,
    own,
    share: share(reviewCount),
    reviews: copy.t("report.segment.reviews", { n: reviewCount }),
  });
  return {
    summary: copy.t("report.segment.summary", { analysed: segment.analysed, category: readings.ficha.categoria ?? copy.t("report.noCategory") }),
    average: copy.t("report.segment.average", { n: segment.average }),
    averageShare: share(segment.average),
    barsLabel: copy.t("report.segment.barsLabel", { name: readings.ficha.nome, position: segment.ownPosition, total: segment.ranked.length }),
    top: topOf(segment).map(bar),
    bars: segment.ranked.map(bar),
    map: mapVista(readings),
  };
}
