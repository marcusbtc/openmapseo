import { RANK_OUTSIDE } from "@/features/grid/model";
import { foldKey } from "@/features/keywords/types";

import type { Cluster } from "./cluster";
import type { KeywordItem } from "./model";

export type WordPosition = { readingId: string; rank: number | null; top3Percent: number; readOn: string };
export type WordPositions = Readonly<Record<string, WordPosition>>;

export type ListNumbers = { words: number; searches: number; withVolume: number; measured: number; inTop3: number };

export type NextStep =
  | { kind: "volume" }
  | { kind: "measure"; item: KeywordItem }
  | { kind: "schedule" }
  | { kind: "improve"; item: KeywordItem; position: WordPosition };

export type StepRights = { readVolume: boolean; measure: boolean; schedule: boolean };

export type WordGroup = { name: string; items: KeywordItem[]; searches: number };

const TOP = 3;

export const positionOf = (positions: WordPositions, keyword: string): WordPosition | null => positions[foldKey(keyword)] ?? null;

export const isInTop3 = (position: WordPosition): boolean => position.rank !== null && position.rank <= TOP;

export function shownRank(average: number): number | null {
  const rank = Math.max(1, Math.round(average));
  return rank >= RANK_OUTSIDE ? null : rank;
}

export function bySearches(items: readonly KeywordItem[]): KeywordItem[] {
  return [...items].sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1) || a.keyword.localeCompare(b.keyword));
}

export function listNumbers(items: readonly KeywordItem[], positions: WordPositions): ListNumbers {
  const measured = items.flatMap((item) => positionOf(positions, item.keyword) ?? []);
  return {
    words: items.length,
    searches: items.reduce((sum, item) => sum + (item.volume ?? 0), 0),
    withVolume: items.filter((item) => item.volume !== null).length,
    measured: measured.length,
    inTop3: measured.filter(isInTop3).length,
  };
}

export function nextStep(items: readonly KeywordItem[], positions: WordPositions, scheduled: boolean, rights: StepRights): NextStep | null {
  const ordered = bySearches(items);
  const first = ordered[0];
  if (!first) return null;
  if (rights.readVolume && items.every((item) => item.volume === null)) return { kind: "volume" };
  const measured = ordered.flatMap((item) => {
    const position = positionOf(positions, item.keyword);
    return position ? [{ item, position }] : [];
  });
  if (!measured.length) return rights.measure ? { kind: "measure", item: first } : null;
  if (rights.schedule && !scheduled) return { kind: "schedule" };
  const behind = measured.find(({ position }) => !isInTop3(position));
  return behind ? { kind: "improve", ...behind } : null;
}

export function wordGroups(items: readonly KeywordItem[], clusters: readonly Cluster[], joinSingles: boolean): WordGroup[] {
  const byKey = new Map(items.map((item) => [foldKey(item.keyword), item]));
  const groups = clusters.map((cluster) => groupOf(cluster.name, cluster.keywords.flatMap((keyword) => byKey.get(foldKey(keyword)) ?? [])));
  if (!joinSingles) return groups.filter((group) => group.items.length > 0);
  const stands = (group: WordGroup) => group.name !== "" && group.items.length > 1;
  const rest = groups.filter((group) => !stands(group)).flatMap((group) => group.items);
  return [...groups.filter(stands), ...(rest.length ? [groupOf("", rest)] : [])];
}

function groupOf(name: string, items: readonly KeywordItem[]): WordGroup {
  return { name, items: bySearches(items), searches: items.reduce((sum, item) => sum + (item.volume ?? 0), 0) };
}

export function matching(items: readonly KeywordItem[], search: string): KeywordItem[] {
  const wanted = foldKey(search);
  return wanted ? items.filter((item) => foldKey(item.keyword).includes(wanted)) : [...items];
}
