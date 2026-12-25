import { z } from "zod";

import { mosaicSlot, osmMosaic, type Center, type Mosaic } from "@/features/grid/model";
import { coordinatesFromMapsLink } from "./coordinates";

export const MAX_COMPETITORS = 10;
export const PLACES_IN_SEARCH = 20;

const textOrNull = z.string().nullable();
const numberOrNull = z.number().finite().nullable();

const competitorSchema = z.object({
  placeId: z.string(),
  name: z.string().min(1),
  address: textOrNull,
  category: textOrNull,
  rating: numberOrNull,
  reviewCount: numberOrNull,
  site: textOrNull,
  phone: textOrNull,
  mapsLink: textOrNull,
  latitude: numberOrNull,
  longitude: numberOrNull,
  rank: z.number().int().min(1),
});

const readingSchema = z.object({
  version: z.literal(1),
  term: z.string().min(1),
  city: z.string().min(1),
  source: z.enum(["dataforseo", "reach", "google", "exemplo"]),
  searched: z.number().int().min(0),
  you: z.object({
    name: z.string(),
    rank: z.number().int().min(1).nullable(),
    rating: numberOrNull,
    reviewCount: numberOrNull,
    hasSite: z.boolean(),
    latitude: numberOrNull,
    longitude: numberOrNull,
  }),
  competitors: z.array(competitorSchema).max(MAX_COMPETITORS),
});

export type Competitor = z.infer<typeof competitorSchema>;
export type CompetitorsSource = CompetitorsReading["source"];
export type CompetitorsReading = z.infer<typeof readingSchema>;

function readReading(raw: unknown): CompetitorsReading | null {
  const read = readingSchema.safeParse(raw);
  return read.success ? read.data : null;
}

export function readReadingJson(text: string): CompetitorsReading | null {
  try {
    return readReading(JSON.parse(text));
  } catch {
    return null;
  }
}

export type MapsPlace = {
  placeId: string;
  name: string;
  address: string | null;
  rating: number | null;
  reviewCount: number | null;
  site: string | null;
  phone: string | null;
  linkMaps: string | null;
  category: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type BaseProfile = {
  nome: string;
  placeId: string | null;
  linkMaps: string | null;
  nota: number | null;
  totalAvaliacoes: number | null;
  site: string | null;
};

export function comparableName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function isYou(place: MapsPlace, profile: BaseProfile): boolean {
  if (profile.placeId && place.placeId === profile.placeId) return true;
  const a = comparableName(place.name);
  return a.length > 0 && a === comparableName(profile.nome);
}

export function buildReading(input: {
  perfil: BaseProfile;
  termo: string;
  cidade: string;
  fonte: CompetitorsSource;
  places: MapsPlace[];
}): CompetitorsReading {
  const { perfil: profile, places } = input;
  const ownIndex = places.findIndex((l) => isYou(l, profile));
  const finding = ownIndex >= 0 ? places[ownIndex] : null;
  const linkCenter = coordinatesFromMapsLink(profile.linkMaps);
  const seenItems = new Set<string>();
  const competitors: Competitor[] = [];
  places.forEach((l, i) => {
    if (i === ownIndex || isYou(l, profile)) return;
    const key = l.placeId || comparableName(l.name);
    if (seenItems.has(key)) return;
    seenItems.add(key);
    if (competitors.length >= MAX_COMPETITORS) return;
    competitors.push({
      placeId: l.placeId,
      name: l.name,
      address: l.address,
      category: l.category,
      rating: l.rating,
      reviewCount: l.reviewCount,
      site: l.site,
      phone: l.phone,
      mapsLink: l.linkMaps,
      latitude: l.latitude,
      longitude: l.longitude,
      rank: i + 1,
    });
  });
  return {
    version: 1,
    term: input.termo,
    city: input.cidade,
    source: input.fonte,
    searched: places.length,
    you: {
      name: profile.nome,
      rank: finding ? ownIndex + 1 : null,
      rating: finding?.rating ?? profile.nota,
      reviewCount: finding?.reviewCount ?? profile.totalAvaliacoes,
      hasSite: Boolean(finding?.site ?? profile.site),
      latitude: finding?.latitude ?? linkCenter?.latitude ?? null,
      longitude: finding?.longitude ?? linkCenter?.longitude ?? null,
    },
    competitors: competitors,
  };
}

export type SegmentAverage = {
  total: number;
  rating: number | null;
  reviews: number | null;
  medianReviews: number | null;
  withSite: number;
  withPhone: number;
};

function numbers(values: Array<number | null>): number[] {
  return values.filter((v): v is number => typeof v === "number" && Number.isFinite(v));
}

function median(v: number[]): number | null {
  if (v.length === 0) return null;
  const o = [...v].sort((a, b) => a - b);
  const middle = Math.floor(o.length / 2);
  return o.length % 2 ? o[middle] : Math.round((o[middle - 1] + o[middle]) / 2);
}

export function segmentAverage(competitors: readonly Competitor[]): SegmentAverage {
  const ratings = numbers(competitors.map((c) => c.rating));
  const reviews = numbers(competitors.map((c) => c.reviewCount));
  return {
    total: competitors.length,
    rating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
    reviews: reviews.length ? Math.round(reviews.reduce((a, b) => a + b, 0) / reviews.length) : null,
    medianReviews: median(reviews),
    withSite: competitors.filter((c) => !!c.site).length,
    withPhone: competitors.filter((c) => !!c.phone).length,
  };
}

export type Tone = "ok" | "aviso" | "ruim";

export type Comparison =
  | { key: "posicao"; tone: Tone; rank: number | null; searched: number }
  | { key: "nota"; tone: Tone; you: number | null; average: number | null; difference: number | null }
  | { key: "avaliacoes"; tone: Tone; you: number | null; average: number | null; difference: number | null }
  | { key: "site"; tone: Tone; hasSite: boolean; withSite: number; total: number };

export function compare(reading: CompetitorsReading, average: SegmentAverage): Comparison[] {
  const { you } = reading;
  const rank: Comparison = {
    key: "posicao",
    rank: you.rank,
    searched: reading.searched,
    tone: you.rank === null ? "ruim" : you.rank <= 3 ? "ok" : you.rank <= 10 ? "aviso" : "ruim",
  };

  const ratingDelta = you.rating !== null && average.rating !== null ? Math.round((you.rating - average.rating) * 10) / 10 : null;
  const rating: Comparison = {
    key: "nota",
    you: you.rating,
    average: average.rating,
    difference: ratingDelta,
    tone: ratingDelta === null ? "aviso" : ratingDelta >= 0 ? "ok" : ratingDelta >= -0.3 ? "aviso" : "ruim",
  };

  const ruler = average.medianReviews ?? average.reviews;
  const reviewDelta = you.reviewCount !== null && ruler !== null ? you.reviewCount - ruler : null;
  const reviews: Comparison = {
    key: "avaliacoes",
    you: you.reviewCount,
    average: ruler,
    difference: reviewDelta,
    tone: reviewDelta === null ? "aviso" : reviewDelta >= 0 ? "ok" : ruler && you.reviewCount !== null && you.reviewCount >= ruler / 2 ? "aviso" : "ruim",
  };

  const site: Comparison = {
    key: "site",
    hasSite: you.hasSite,
    withSite: average.withSite,
    total: average.total,
    tone: you.hasSite ? "ok" : average.total > 0 && average.withSite / average.total >= 0.5 ? "ruim" : "aviso",
  };

  return [rank, rating, reviews, site];
}

type MapPin = {
  key: string;
  you: boolean;
  rank: number | null;
  name: string;
  left: number;
  topo: number;
};

export type CompetitorsMap = { mosaic: Mosaic; pins: MapPin[]; noPlace: number };

function hasCoordinate<T extends { latitude: number | null; longitude: number | null }>(c: T): c is T & Center {
  return typeof c.latitude === "number" && typeof c.longitude === "number";
}

export function distanceKm(a: Center, b: Center): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

const KM_LIMIT = 60;

export function readingMap(reading: CompetitorsReading): CompetitorsMap | null {
  const you = hasCoordinate(reading.you) ? { latitude: reading.you.latitude, longitude: reading.you.longitude } : null;
  const withPlace = reading.competitors.filter(hasCoordinate);
  const centerRef = you ?? (withPlace[0] ? { latitude: withPlace[0].latitude, longitude: withPlace[0].longitude } : null);
  if (!centerRef) return null;
  const near = withPlace.filter((c) => distanceKm(centerRef, c) <= KM_LIMIT);
  const points: Center[] = [...(you ? [you] : []), ...near.map((c) => ({ latitude: c.latitude, longitude: c.longitude }))];
  const mosaic = osmMosaic(points);
  const pins: MapPin[] = near.map((c) => ({
    key: c.placeId || `${c.rank}`,
    you: false,
    rank: c.rank,
    name: c.name,
    ...mosaicSlot(c, mosaic),
  }));
  if (you) pins.push({ key: "voce", you: true, rank: reading.you.rank, name: reading.you.name, ...mosaicSlot(you, mosaic) });
  return { mosaic, pins, noPlace: reading.competitors.length - near.length };
}

const SAMPLE_CENTER = { latitude: -25.5163, longitude: -54.5854 };

function near(northM: number, eastM: number): { latitude: number; longitude: number } {
  const lat = SAMPLE_CENTER.latitude + (northM / 6_378_137) * (180 / Math.PI);
  const lon = SAMPLE_CENTER.longitude + (eastM / (6_378_137 * Math.cos((SAMPLE_CENTER.latitude * Math.PI) / 180))) * (180 / Math.PI);
  return { latitude: Math.round(lat * 1e6) / 1e6, longitude: Math.round(lon * 1e6) / 1e6 };
}

function sample(name: string, rating: number, total: number, site: boolean, north: number, east: number): MapsPlace {
  return {
    placeId: `exemplo-${comparableName(name).replace(/ /g, "-")}`,
    name,
    address: null,
    rating,
    reviewCount: total,
    site: site ? "https://exemplo.invalid" : null,
    phone: "(45) 0000-0000",
    linkMaps: null,
    category: "Pet shop",
    ...near(north, east),
  };
}

export const SAMPLE_READING: CompetitorsReading = buildReading({
  perfil: { nome: "Pet Shop do Largo", placeId: null, linkMaps: null, nota: 4.6, totalAvaliacoes: 87, site: null },
  termo: "Pet shop",
  cidade: "Foz do Iguaçu",
  fonte: "exemplo",
  places: [
    sample("Bicho Feliz Pet Center", 4.8, 412, true, 900, -1_400),
    sample("Patas & Cia", 4.7, 268, true, -1_200, 600),
    sample("Clínica e Pet Amigo Fiel", 4.5, 190, true, 2_100, 1_800),
    sample("Mundo Animal Foz", 4.4, 153, false, -600, -2_300),
    { ...sample("Pet Shop do Largo", 4.6, 87, false, 0, 0) },
    sample("Casa do Criador", 4.2, 121, false, 3_000, -500),
    sample("Banho & Tosa Vila A", 4.9, 64, false, -2_600, 2_400),
    sample("Pet Vida Centro", 4.3, 98, true, 1_500, 3_200),
    sample("AuMiau Petshop", 4.6, 45, false, -3_100, -1_700),
    sample("Rações Três Fronteiras", 4.1, 77, true, 400, 4_100),
    sample("Toca do Pet", 4.7, 39, false, -1_900, -3_600),
  ],
});

const CITY_WITH_STATE = /^(?<city>.+?)\s+-\s+[A-Z]{2}$/;

export function addressCity(address: string | null): string | null {
  const snippet = address
    ?.split(",")
    .map((part) => part.trim())
    .find((part) => CITY_WITH_STATE.test(part));
  return snippet?.match(CITY_WITH_STATE)?.groups?.city.trim() ?? null;
}
