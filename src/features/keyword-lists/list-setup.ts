import type { StageArea } from "@/features/home/street-map";
import type { SuggestConfig } from "@/features/keyword-suggestions/chips";

import type { KeywordItem } from "./model";
import type { WordGroup, WordPositions } from "./overview";

export type ListLink = { id: string; name: string; count: number; href: string };

export type Measuring = { credits: number; balance: number; mustAddCredits: boolean };

export type BoardSetup = {
  businessId: string | null;
  lists: ListLink[];
  place: StageArea;
  suggest: SuggestConfig | null;
  canWrite: boolean;
  itemsMax: number;
};

export type OpenedList = {
  id: string;
  name: string;
  profileId: string | null;
  items: KeywordItem[];
  city: string | null;
  country: string | null;
  topics: WordGroup[];
  topicsByAi: boolean;
  positions: WordPositions;
  scheduled: string[];
};

export type ListSetup = BoardSetup & {
  list: OpenedList;
  profiles: ReadonlyArray<{ id: string; label: string }>;
  canSchedule: boolean;
  measuring: Measuring;
  volumeCredits: number | null;
  aiCredits: number | null;
};
