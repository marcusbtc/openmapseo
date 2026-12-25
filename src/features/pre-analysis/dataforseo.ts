import { isCid, type DayHours, type HoursBand, type Review, type Competitor, type Coordinate, type Listing, type PlaceId, type Post, type SegmentReading, type Weekday } from "./types";

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export const ENDPOINTS_PRE = {
  info: "business_data/google/my_business_info/live",
  maps: "serp/google/maps/live/advanced",
  reviewsPost: "business_data/google/reviews/task_post",
  reviewsGet: "business_data/google/reviews/task_get/",
  updatesPost: "business_data/google/my_business_updates/task_post",
  updatesGet: "business_data/google/my_business_updates/task_get/",
} as const;

const REVIEWS_STEP = 10;
const REVIEWS_MAX = 50;
const POSTS_READ_MAX = 5;
const PRE_ANALYSIS_COMPETITORS = 5;
const SEGMENT_SIZE = 100;
const TEXT_MAX = 280;
const DEFAULT_LOCATION = 2840;

export const QUEUED = new Set([20100, 40601, 40602]);
export const NO_RESULTS = 40102;

export type ApiRequest = { endpoint: string; body: unknown[] };

export function firstTask(body: unknown): Obj {
  return obj(list(obj(body).tasks)[0]);
}

export function firstResult(body: unknown): Obj | null {
  const r = list(firstTask(body).result)[0];
  return r && typeof r === "object" ? (r as Obj) : null;
}

function coordinate(c: Coordinate, radius: number): string {
  return `${c.latitude.toFixed(7)},${c.longitude.toFixed(7)},${radius}`;
}

function local(c: Coordinate | null, radius = 200) {
  return c ? { location_coordinate: coordinate(c, radius) } : { location_code: DEFAULT_LOCATION };
}

function keywordOf(id: string): string {
  return isCid(id) ? `cid:${id}` : `place_id:${id}`;
}

export function listingRequest(placeId: PlaceId, language: string): ApiRequest {
  return { endpoint: ENDPOINTS_PRE.info, body: [{ keyword: keywordOf(placeId), language_code: language, location_code: DEFAULT_LOCATION }] };
}

export function reviewsDepth(total: number): number {
  return Math.min(REVIEWS_MAX, Math.max(REVIEWS_STEP, Math.ceil(total / REVIEWS_STEP) * REVIEWS_STEP));
}

export function reviewsRequest(placeId: string, c: Coordinate | null, language: string, total: number): ApiRequest {
  return {
    endpoint: ENDPOINTS_PRE.reviewsPost,
    body: [{ ...(isCid(placeId) ? { cid: placeId } : { place_id: placeId }), ...local(c), language_code: language, depth: reviewsDepth(total), sort_by: "newest", priority: 2 }],
  };
}

export function postsRequest(placeId: string, c: Coordinate | null, language: string): ApiRequest {
  return {
    endpoint: ENDPOINTS_PRE.updatesPost,
    body: [{ keyword: keywordOf(placeId), ...local(c), language_code: language, depth: 10, priority: 2 }],
  };
}

export function competitorsRequest(category: string, c: Coordinate, language: string): ApiRequest {
  return {
    endpoint: ENDPOINTS_PRE.maps,
    body: [{ keyword: category, location_coordinate: `${c.latitude.toFixed(7)},${c.longitude.toFixed(7)},14z`, language_code: language, depth: SEGMENT_SIZE }],
  };
}

export function searchLanguageOf(locale: string): string {
  const base = locale.toLowerCase().split(/[-_]/)[0] ?? "";
  return /^[a-z]{2}$/.test(base) ? base : "en";
}

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

const MINUTES_IN_DAY = 24 * 60;

function minuteOf(v: unknown): number | null {
  const h = num(obj(v).hour);
  const m = num(obj(v).minute) ?? 0;
  if (h === null || h < 0 || h > 24 || m < 0 || m > 59) return null;
  return Math.min(MINUTES_IN_DAY, Math.round(h * 60 + m));
}

function bandOf(v: unknown): HoursBand | null {
  const opens = minuteOf(obj(v).open);
  const closes = minuteOf(obj(v).close);
  return opens === null || closes === null ? null : { opens, closes };
}

export function hoursOf(item: Obj): DayHours[] | null {
  const table = obj(obj(obj(item.work_time).work_hours).timetable);
  const days: DayHours[] = [];
  DAYS.forEach((dayKey, index) => {
    const bands = list(table[dayKey])
      .map(bandOf)
      .filter((band): band is HoursBand => band !== null);
    if (bands.length) days.push({ day: index as Weekday, bands });
  });
  return days.length ? days : null;
}

function attributesOf(item: Obj): string[] {
  const groups = obj(obj(item.attributes).available_attributes);
  const ids = Object.values(groups).flatMap((g) => list(g).filter((a): a is string => typeof a === "string" && a.trim().length > 0));
  return [...new Set(ids.map((id) => id.trim()))];
}

function siteOf(item: Obj): string | null {
  const url = str(item.url);
  if (url && /^https?:\/\//i.test(url) && !/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url)) return url;
  const domain = str(item.domain);
  return domain ? `https://${domain}` : null;
}

function imagesOf(item: Obj): Pick<Listing, "hasCover" | "hasLogo"> {
  return {
    ...("main_image" in item ? { hasCover: str(item.main_image) !== null } : {}),
    ...("logo" in item ? { hasLogo: str(item.logo) !== null } : {}),
  };
}

function coordinateOf(item: Obj): Coordinate | null {
  const latitude = num(item.latitude);
  const longitude = num(item.longitude);
  return latitude !== null && longitude !== null ? { latitude, longitude } : null;
}

function countOf(v: unknown): number {
  return Math.max(0, Math.floor(num(v) ?? 0));
}

function addressOf(item: Obj): string | null {
  const direct = str(item.address);
  if (direct) return direct;
  const info = obj(item.address_info);
  return [str(info.address), str(info.city), str(info.region), str(info.country_code)].filter(Boolean).join(", ") || null;
}

export type ParsedListing = {
  listing: Listing;
  placeId: string | null;
  cid: string | null;
  coordinate: Coordinate | null;
};

export function listingFromBody(body: unknown, request: PlaceId): ParsedListing | null {
  const item = obj(list(firstResult(body)?.items)[0]);
  const name = str(item.title);
  if (!name) return null;
  const placeId = str(item.place_id);
  const cid = str(item.cid);
  if (isCid(request) ? cid !== request : placeId && placeId !== request) return null;
  const rating = obj(item.rating);
  const services = list(item.services)
    .map((s) => (typeof s === "string" ? str(s) : str(obj(s).title)))
    .filter((s): s is string => s !== null);
  return {
    placeId,
    cid,
    coordinate: coordinateOf(item),
    listing: {
      nome: name,
      endereco: addressOf(item),
      telefone: str(item.phone),
      site: siteOf(item),
      categoria: str(item.category),
      reivindicado: item.is_claimed === true,
      descricao: str(item.description),
      servicos: [...new Set(services)],
      atributos: attributesOf(item),
      horario: hoursOf(item),
      faqNoSite: false,
      nota: num(rating.value),
      totalAvaliacoes: countOf(rating.votes_count),
      totalFotos: countOf(item.total_photos),
      ...imagesOf(item),
    },
  };
}

function moment(v: unknown): string | null {
  const t = str(v);
  if (!t) return null;
  const d = new Date(t.replace(" +00:00", "Z").replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function short(t: string | null): string | null {
  if (!t) return null;
  const clean = t.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  return clean.length > TEXT_MAX ? `${clean.slice(0, TEXT_MAX - 1)}…` : clean;
}

export function resultReviews(result: unknown): Review[] {
  return list(obj(result).items)
    .map(obj)
    .filter((i) => num(obj(i.rating).value) !== null)
    .slice(0, REVIEWS_MAX)
    .map((i) => ({
      data: moment(i.timestamp),
      nota: Math.min(5, Math.max(1, Math.round(num(obj(i.rating).value) ?? 0))),
      texto: short(str(i.original_review_text) ?? str(i.review_text)),
      respondida: Boolean(str(i.owner_answer) ?? str(i.original_owner_answer)),
    }));
}

export function resultPosts(result: unknown): Post[] {
  return list(obj(result).items)
    .map(obj)
    .filter((i) => i.type === undefined || i.type === "google_business_post")
    .map((i) => ({
      data: moment(i.timestamp),
      tipo: str(obj(list(i.links)[0]).title),
      texto: short(str(i.post_text) ?? str(i.snippet)),
    }))
    .sort((a, b) => (b.data ?? "").localeCompare(a.data ?? ""))
    .slice(0, POSTS_READ_MAX);
}

type OwnIds = { placeId: string | null; cid: string | null };

function othersOnMap(result: unknown, own: OwnIds): Obj[] {
  return list(obj(result).items)
    .map(obj)
    .filter((i) => i.type === undefined || i.type === "maps_search")
    .filter((i) => !(own.placeId && str(i.place_id) === own.placeId) && !(own.cid && str(i.cid) === own.cid))
    .filter((i) => str(i.title));
}

export function resultCompetitors(result: unknown, own: OwnIds): Competitor[] {
  return othersOnMap(result, own)
    .slice(0, PRE_ANALYSIS_COMPETITORS)
    .map((i, n) => ({
      posicao: num(i.rank_absolute) ?? n + 1,
      nome: str(i.title) ?? "",
      categoria: str(i.category),
      nota: num(obj(i.rating).value),
    }));
}

export function resultSegment(result: unknown, own: OwnIds & { coordinate: Coordinate | null }): SegmentReading {
  return {
    own: own.coordinate,
    places: othersOnMap(result, own)
      .slice(0, SEGMENT_SIZE)
      .map((i) => ({
        name: str(i.title) ?? "",
        rating: num(obj(i.rating).value),
        reviewCount: countOf(obj(i.rating).votes_count),
        coordinate: coordinateOf(i),
      })),
  };
}

const FAQ = /\bfaqs?\b|frequently asked|perguntas frequentes|preguntas frecuentes|"FAQPage"/i;

export function hasFaq(html: string): boolean {
  return FAQ.test(html);
}
