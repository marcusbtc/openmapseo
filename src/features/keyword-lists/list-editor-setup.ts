import type { SuggestConfig } from "@/features/keyword-suggestions/chips";

import type { Cluster, Intent } from "./cluster";
import type { KeywordItem } from "./model";

export type ListTexts = Readonly<Record<string, string>> & { intents: Readonly<Record<Intent, string>>; errors: Readonly<Record<string, string>> };

export type EditorList = { id: string; name: string; profileId: string | null; items: KeywordItem[]; city: string | null; aiClusters: { clusters: Cluster[]; builtAt: string } | null };

export type ListEditorSetup = {
  list: EditorList;
  businessId: string | null;
  freeClusters: Cluster[];
  profiles: ReadonlyArray<{ id: string; label: string }>;
  t: ListTexts;
  locale: string;
  canWrite: boolean;
  aiPrice: string | null;
  volumePrice: string | null;
  suggest: SuggestConfig | null;
  itemsMax: number;
};

export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));
}
