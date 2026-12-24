import type { ReactNode } from "react";

import type { SuggestConfig } from "@/features/keyword-suggestions/chips";

import type { Cluster, Intent } from "./cluster";
import type { KeywordItem } from "./model";
import type { WordPositions } from "./overview";

export type ListTexts = Readonly<Record<string, string>> & { wants: Readonly<Record<Exclude<Intent, "general">, string>>; errors: Readonly<Record<string, string>> };

export type EditorList = { id: string; name: string; profileId: string | null; items: KeywordItem[]; city: string | null; aiClusters: Cluster[] | null };

export type PaidAction = { label: string; done: { free: string; charged: string } };

export type ShownStep = { title: string; text: string; action: { label: string; href: string } | "volume" };

export type ListEditorSetup = {
  list: EditorList;
  businessId: string | null;
  freeClusters: Cluster[];
  positions: WordPositions;
  profiles: ReadonlyArray<{ id: string; label: string }>;
  t: ListTexts;
  locale: string;
  canWrite: boolean;
  aiGroups: PaidAction | null;
  volume: PaidAction | null;
  step: ShownStep | null;
  numbers: ReactNode;
  suggest: SuggestConfig | null;
  itemsMax: number;
};

export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}
