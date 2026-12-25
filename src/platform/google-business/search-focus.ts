import type { ScRow, ScSearch } from "./search-console-api";

export type FocusKind = "fewClicks" | "nearFirstPage" | "lostPlaces";
export type SearchFocus = { kind: FocusKind; search: ScSearch; page: string | null };

const MAX_FOCUS = 3;
const FIRST_PAGE_END = 10;
const SECOND_PAGE_END = 20;
const LOW_CLICK_RATE = 0.02;
const LOST_PLACES = 3;
const SHOWN_OFTEN = 50;
const SHOWN_ENOUGH = 10;

const placesLost = (search: ScSearch) => (search.positionBefore === null ? 0 : search.position - search.positionBefore);
const mostShownFirst = (a: ScSearch, b: ScSearch) => b.impressions - a.impressions;

export function mostShownPages(rows: readonly ScRow[]): Map<string, string> {
  const pages = new Map<string, { page: string; impressions: number }>();
  for (const { keys, impressions } of rows) {
    const [search, page] = keys;
    if (!search || !page) continue;
    const known = pages.get(search);
    if (!known || impressions > known.impressions) pages.set(search, { page, impressions });
  }
  return new Map([...pages].map(([search, { page }]) => [search, page]));
}

export function searchFocus(searches: readonly ScSearch[], pages: ReadonlyMap<string, string>): SearchFocus[] {
  const candidates: Array<[FocusKind, ScSearch[]]> = [
    ["fewClicks", searches.filter((s) => s.impressions >= SHOWN_OFTEN && s.position <= FIRST_PAGE_END && s.ctr < LOW_CLICK_RATE).sort(mostShownFirst)],
    ["nearFirstPage", searches.filter((s) => s.impressions >= SHOWN_OFTEN && s.position > FIRST_PAGE_END && s.position <= SECOND_PAGE_END && placesLost(s) < LOST_PLACES).sort(mostShownFirst)],
    ["lostPlaces", searches.filter((s) => s.impressions >= SHOWN_ENOUGH && placesLost(s) >= LOST_PLACES).sort((a, b) => placesLost(b) - placesLost(a))],
  ];
  const chosen = new Map<string, SearchFocus>();
  for (let turn = 0; turn < MAX_FOCUS; turn += 1) {
    for (const [kind, found] of candidates) {
      const search = found.find((s) => !chosen.has(s.query));
      if (search && chosen.size < MAX_FOCUS) chosen.set(search.query, { kind, search, page: pages.get(search.query) ?? null });
    }
  }
  return [...chosen.values()];
}
