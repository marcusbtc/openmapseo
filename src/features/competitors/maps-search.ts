import type { Center } from "@/features/grid/model";
import { firstTaskStatus, NO_RESULTS, TASK_READY } from "@/platform/dataforseo/queue";

import type { MapsPlace } from "./model";

export const MAPS_SEARCH_ENDPOINT = "serp/google/maps/live/advanced";
export const MAPS_SEARCH_COST_MICRO_USD = 2_000;

const BRAZIL_LOCATION_CODE = 2076;
const SEARCH_ZOOM = 14;

type JsonObject = Record<string, unknown>;
const asObject = (value: unknown): JsonObject => (value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {});
const asList = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const finite = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

export type MapsSearchQuery = { term: string; city: string; center: Center | null; depth: number; cityCode?: number | null };

function location(query: MapsSearchQuery) {
  if (query.center) {
    const { latitude, longitude } = query.center;
    return { keyword: query.term, location_coordinate: `${latitude.toFixed(7)},${longitude.toFixed(7)},${SEARCH_ZOOM}z` };
  }
  return { keyword: `${query.term} ${query.city}`, location_code: query.cityCode ?? BRAZIL_LOCATION_CODE };
}

export function mapsSearchRequest(query: MapsSearchQuery): { endpoint: string; body: unknown[] } {
  return {
    endpoint: MAPS_SEARCH_ENDPOINT,
    body: [{ ...location(query), language_code: "pt", depth: query.depth }],
  };
}

function websiteOf(item: JsonObject): string | null {
  const url = text(item.url);
  if (!url || !/^https?:\/\//i.test(url)) return null;
  return /google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url) ? null : url;
}

function mapsLinkOf(item: JsonObject, name: string, placeId: string | null): string | null {
  const cid = text(item.cid);
  if (placeId) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}&query_place_id=${encodeURIComponent(placeId)}`;
  return cid ? `https://www.google.com/maps?cid=${encodeURIComponent(cid)}` : null;
}

export function placesFromMapsSearch(body: unknown): MapsPlace[] {
  const task = asObject(asList(asObject(body).tasks)[0]);
  const result = asObject(asList(task.result)[0]);
  const places: MapsPlace[] = [];
  for (const raw of asList(result.items)) {
    const item = asObject(raw);
    if (item.type !== undefined && item.type !== "maps_search") continue;
    const name = text(item.title);
    const placeId = text(item.place_id);
    const id = placeId ?? (text(item.cid) ? `cid:${text(item.cid)}` : null);
    if (!name || !id) continue;
    const rating = asObject(item.rating);
    const score = finite(rating.value);
    places.push({
      placeId: id,
      nome: name,
      endereco: text(item.address),
      nota: score !== null && score > 0 ? score : null,
      totalAvaliacoes: finite(rating.votes_count),
      site: websiteOf(item),
      telefone: text(item.phone),
      linkMaps: mapsLinkOf(item, name, placeId),
      categoria: text(item.category),
      latitude: finite(item.latitude),
      longitude: finite(item.longitude),
    });
  }
  return places;
}

export function placesOfFinishedSearch(body: unknown): MapsPlace[] {
  const status = firstTaskStatus(body);
  if (status !== null && status !== TASK_READY && status !== NO_RESULTS) throw new Error(`DataForSEO Maps search failed: task ${status}`);
  return placesFromMapsSearch(body);
}
