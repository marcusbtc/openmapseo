import { distance } from "@/features/grid/lattice";

import type { Coordinate, Readings } from "./types";

const TOP = 10;
const FAR = 3;

export type RankedPlace = { position: number; name: string; rating: number | null; reviewCount: number; own: boolean };

export type MapPoint = Coordinate & { name: string; own: boolean };

export type Segment = {
  analysed: number;
  average: number;
  ownCount: number;
  ownPosition: number;
  ranked: RankedPlace[];
};

export function segmentOf(readings: Readings): Segment | null {
  const places = readings.segment?.places ?? [];
  if (places.length === 0) return null;
  const ownCount = readings.listing.totalAvaliacoes;
  const ranked = [
    { name: readings.listing.nome, rating: readings.listing.nota, reviewCount: ownCount, own: true },
    ...places.map(({ name, rating, reviewCount }) => ({ name, rating, reviewCount, own: false })),
  ]
    .sort((a, b) => b.reviewCount - a.reviewCount)
    .map((place, index) => ({ ...place, position: index + 1 }));
  return {
    analysed: places.length,
    average: Math.round(places.reduce((sum, place) => sum + place.reviewCount, 0) / places.length),
    ownCount,
    ownPosition: ranked.findIndex((place) => place.own) + 1,
    ranked,
  };
}

export function topOf(segment: Segment): RankedPlace[] {
  const top = segment.ranked.slice(0, TOP);
  return segment.ownPosition > TOP ? [...top, segment.ranked[segment.ownPosition - 1]] : top;
}

export function mapPointsOf(readings: Readings): MapPoint[] {
  const own = readings.segment?.own;
  if (!own) return [];
  const away = (place: Coordinate) => distance(own.latitude, own.longitude, place.latitude, place.longitude);
  const others = (readings.segment?.places ?? []).flatMap(({ name, coordinate }) => (coordinate ? [{ ...coordinate, name, own: false }] : []));
  if (others.length === 0) return [];
  const distances = others.map(away).sort((a, b) => a - b);
  const limit = distances[Math.floor(distances.length / 2)] * FAR;
  return [...others.filter((place) => away(place) <= limit), { ...own, name: readings.listing.nome, own: true }];
}
