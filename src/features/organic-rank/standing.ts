import { DEPTH, summarize, type Device, type Pais, type RankRow } from "./read";

export const ZONES = ["top", "first", "second", "far", "missing"] as const;
export type Zone = (typeof ZONES)[number];

const RESULTS_PER_PAGE = 10;
const FIRST_PAGE: readonly Zone[] = ["top", "first"];
const SMALLEST_DROP = 2;
const MAX_FOCUS = 3;

export function zoneOf(rank: number | null): Zone {
  if (rank === null) return "missing";
  if (rank <= 3) return "top";
  if (rank <= RESULTS_PER_PAGE) return "first";
  return rank <= 2 * RESULTS_PER_PAGE ? "second" : "far";
}

export function pageOf(rank: number): number {
  return Math.ceil(rank / RESULTS_PER_PAGE);
}

export type ZoneCounts = Record<Zone, number>;

export function countZones(ranks: readonly (number | null)[]): ZoneCounts {
  const counts: ZoneCounts = { top: 0, first: 0, second: 0, far: 0, missing: 0 };
  for (const rank of ranks) counts[zoneOf(rank)] += 1;
  return counts;
}

export function firstPageOf(counts: ZoneCounts): number {
  return FIRST_PAGE.reduce((sum, zone) => sum + counts[zone], 0);
}

type SearchSetting = { country: Pais; device: Device };

export const settingKey = ({ country, device }: SearchSetting) => `${country}-${device}`;

const settingOf = (row: RankRow): SearchSetting => ({ country: row.pais, device: row.dispositivo });

export function settingsOf(rows: readonly RankRow[]): SearchSetting[] {
  return [...new Map(rows.map((row) => [settingKey(settingOf(row)), settingOf(row)])).values()];
}

export function rowsOfSetting(rows: readonly RankRow[], setting: SearchSetting): RankRow[] {
  return rows
    .filter((row) => settingKey(settingOf(row)) === settingKey(setting))
    .sort((a, b) => (a.atual.rank ?? Infinity) - (b.atual.rank ?? Infinity) || a.palavra.localeCompare(b.palavra));
}

export type Standing = {
  total: number;
  firstPage: number;
  gained: number | null;
  rose: number;
  dropped: number;
  same: number;
  average: number | null;
};

export function standingOf(rows: readonly RankRow[]): Standing {
  const compared = rows.filter((row) => row.anterior !== undefined);
  const firstPageNow = firstPageOf(countZones(compared.map((row) => row.atual.rank)));
  const firstPageBefore = firstPageOf(countZones(compared.map((row) => row.anterior ?? null)));
  const { rose, dropped, media } = summarize(rows);
  return {
    total: rows.length,
    firstPage: firstPageOf(countZones(rows.map((row) => row.atual.rank))),
    gained: compared.length ? firstPageNow - firstPageBefore : null,
    rose,
    dropped,
    same: compared.length - rose - dropped,
    average: media,
  };
}

export type Focus = { kind: "near" | "dropped" | "left" | "missing"; row: RankRow };

function lostPlaces(row: RankRow): number {
  return row.anterior ? (row.atual.rank ?? DEPTH + 1) - row.anterior : 0;
}

function absence(row: RankRow): Focus["kind"] {
  return row.anterior ? "left" : "missing";
}

export function focusOf(rows: readonly RankRow[]): Focus[] {
  const near = rows
    .filter((row) => zoneOf(row.atual.rank) === "second")
    .sort((a, b) => a.atual.rank! - b.atual.rank!)
    .map((row): Focus => ({ kind: "near", row }));
  const dropped = rows
    .filter((row) => lostPlaces(row) >= SMALLEST_DROP)
    .sort((a, b) => lostPlaces(b) - lostPlaces(a))
    .map((row): Focus => ({ kind: row.atual.rank === null ? absence(row) : "dropped", row }));
  const missing = rows.filter((row) => row.atual.rank === null).map((row): Focus => ({ kind: absence(row), row }));

  const chosen = new Map<RankRow, Focus>();
  for (let turn = 0; turn < MAX_FOCUS; turn += 1) {
    for (const kind of [near, dropped, missing]) {
      const next = kind.find((focus) => !chosen.has(focus.row));
      if (next && chosen.size < MAX_FOCUS) chosen.set(next.row, next);
    }
  }
  return [...chosen.values()];
}
