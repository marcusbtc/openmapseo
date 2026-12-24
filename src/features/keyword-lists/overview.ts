import { RANK_OUTSIDE, type RankBand } from "@/features/grid/model";
import { foldKey } from "@/features/keywords/types";
import type { MapPin } from "@/features/home/dashboard-model";
import type { StageArea } from "@/features/home/street-map";

import type { Cluster } from "./cluster";
import type { KeywordItem } from "./model";

export type WordMap = StageArea & { pins: MapPin[] };
export type WordPosition = {
  readingId: string;
  rank: number | null;
  top3Percent: number;
  readOn: string;
  change: { points: number; since: string } | null;
  map: WordMap;
};
export type WordPositions = Readonly<Record<string, WordPosition>>;

export const WORD_FILTERS = ["all", "top3", "behind", "unmeasured"] as const;
export type WordFilter = (typeof WORD_FILTERS)[number];

export type WordGroup = { name: string; items: KeywordItem[] };

export type ListSummaryNumbers = { words: number; searches: number; withoutVolume: number; measured: number; inTop3: number };

const TOP = 3;

export const positionOf = (positions: WordPositions, keyword: string): WordPosition | null => positions[foldKey(keyword)] ?? null;

export function shownRank(average: number): number | null {
  const rank = Math.max(1, Math.round(average));
  return rank >= RANK_OUTSIDE ? null : rank;
}

export function bandCounts(pins: readonly MapPin[]): Record<RankBand, number> {
  const bands: Record<RankBand, number> = { topo: 0, meio: 0, fundo: 0, fora: 0 };
  for (const pin of pins) bands[pin.band] += 1;
  return bands;
}

export function bySearches(items: readonly KeywordItem[]): KeywordItem[] {
  return [...items].sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1) || a.keyword.localeCompare(b.keyword));
}

export function filterOf(position: WordPosition | null): Exclude<WordFilter, "all"> {
  if (!position) return "unmeasured";
  return position.rank !== null && position.rank <= TOP ? "top3" : "behind";
}

export function filterCounts(items: readonly KeywordItem[], positions: WordPositions): Record<WordFilter, number> {
  const counts: Record<WordFilter, number> = { all: items.length, top3: 0, behind: 0, unmeasured: 0 };
  for (const item of items) counts[filterOf(positionOf(positions, item.keyword))] += 1;
  return counts;
}

export function listNumbers(items: readonly KeywordItem[], positions: WordPositions): ListSummaryNumbers {
  const { all, top3, unmeasured } = filterCounts(items, positions);
  return {
    words: all,
    searches: items.reduce((sum, item) => sum + (item.volume ?? 0), 0),
    withoutVolume: items.filter((item) => item.volume === null).length,
    measured: all - unmeasured,
    inTop3: top3,
  };
}

export function topicGroups(items: readonly KeywordItem[], clusters: readonly Cluster[]): WordGroup[] {
  const byKey = new Map(items.map((item) => [foldKey(item.keyword), item]));
  const groups = clusters.map(({ name, keywords }) => ({ name, items: keywords.flatMap((keyword) => byKey.get(foldKey(keyword)) ?? []) }));
  const stands = ({ name, items: words }: WordGroup) => name !== "" && words.length > 1;
  const named = groups.filter(stands);
  const rest = groups.filter((group) => !stands(group)).flatMap((group) => group.items);
  const all = named.length && rest.length ? [...named, { name: "", items: rest }] : named;
  return all.length > 1 ? all : [];
}

export type WordChoice = { filter: WordFilter; topic: WordGroup | null; search: string };

export function shownWords(items: readonly KeywordItem[], positions: WordPositions, { filter, topic, search }: WordChoice): KeywordItem[] {
  const wanted = foldKey(search);
  const inTopic = topic ? new Set(topic.items.map((item) => foldKey(item.keyword))) : null;
  return bySearches(items).filter((item) => {
    const key = foldKey(item.keyword);
    if (inTopic && !inTopic.has(key)) return false;
    if (wanted && !key.includes(wanted)) return false;
    return filter === "all" || filterOf(positionOf(positions, item.keyword)) === filter;
  });
}

export function openWord(shown: readonly KeywordItem[], positions: WordPositions, chosen: string | null): KeywordItem | null {
  const picked = chosen === null ? undefined : shown.find((item) => foldKey(item.keyword) === foldKey(chosen));
  return picked ?? shown.find((item) => positionOf(positions, item.keyword)) ?? shown[0] ?? null;
}
