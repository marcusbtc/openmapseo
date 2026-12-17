import { LIMIT_MAX, type LeadsQuery, type QueryError, type LeadBusiness } from "./types";

const MAPS_LEADS = "serp/google/maps/live/advanced";

export const COUNTRIES = [
  { id: "BR", local: 2076, idioma: "pt" },
  { id: "PY", local: 2600, idioma: "es" },
  { id: "AR", local: 2032, idioma: "es" },
  { id: "MX", local: 2484, idioma: "es" },
  { id: "PT", local: 2620, idioma: "pt" },
  { id: "ES", local: 2724, idioma: "es" },
  { id: "US", local: 2840, idioma: "en" },
] as const;

function countryById(id: string): (typeof COUNTRIES)[number] | null {
  return COUNTRIES.find((p) => p.id === id) ?? null;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function checkQuery(c: LeadsQuery): QueryError | null {
  if (!c.term.trim()) return "termo_vazio";
  if (!c.city.trim()) return "cidade_vazia";
  if (!countryById(c.country)) return "pais_invalido";
  if (!Number.isInteger(c.limite) || c.limite < 1 || c.limite > LIMIT_MAX) return "limite_invalido";
  return null;
}

const CITY_ZOOM = 12;

export type CityCenter = { latitude: number; longitude: number };

export function mapsRequest(c: LeadsQuery, cityCode: number | null = null, center: CityCenter | null = null): { endpoint: string; corpo: unknown[] } {
  const country = countryById(c.country);
  if (!country) throw new RangeError("pais");
  const where = center
    ? { keyword: c.term.trim(), location_coordinate: `${center.latitude.toFixed(7)},${center.longitude.toFixed(7)},${CITY_ZOOM}z` }
    : { keyword: `${c.term.trim()} ${c.city.trim()}`, location_code: cityCode ?? country.local };
  return {
    endpoint: MAPS_LEADS,
    corpo: [{ ...where, language_code: country.idioma, depth: c.limite }],
  };
}

function siteDe(item: Obj): string {
  const url = str(item.url);
  if (url && /^https?:\/\//i.test(url) && !/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url)) return url;
  return "";
}

function mapsLinkOf(placeId: string | null, cid: string | null, name: string): string {
  if (placeId) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(placeId)}`;
  return `https://www.google.com/maps?cid=${encodeURIComponent(cid ?? "")}`;
}

export function businessesFromBody(body: unknown, limit: number): { items: LeadBusiness[]; found: number; truncated: boolean } {
  const task = obj(list(obj(body).tasks)[0]);
  const result = obj(list(task.result)[0]);
  const seenItems = new Set<string>();
  const all: LeadBusiness[] = [];
  for (const cru of list(result.items)) {
    const item = obj(cru);
    if (item.type !== undefined && item.type !== "maps_search") continue;
    const name = str(item.title);
    const placeId = str(item.place_id);
    const cid = str(item.cid);
    if (!name || (!placeId && !cid)) continue;
    const id = placeId ?? `cid:${cid}`;
    if (seenItems.has(id)) continue;
    seenItems.add(id);
    const review = obj(item.rating);
    const rating = num(review.value);
    all.push({
      id,
      name: name,
      category: str(item.category) ?? "",
      address: str(item.address) ?? "",
      phone: str(item.phone) ?? "",
      site: siteDe(item),
      rating: rating !== null && rating > 0 ? rating : null,
      reviewCount: Math.max(0, Math.trunc(num(review.votes_count) ?? 0)),
      claimed: typeof item.is_claimed === "boolean" ? item.is_claimed : null,
      placeId,
      mapsLink: mapsLinkOf(placeId, cid, name),
    });
  }
  const items = all.slice(0, limit);
  return { items, found: all.length, truncated: all.length > items.length };
}
