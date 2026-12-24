import type { Center, SpacingMeters } from "@/features/grid/lattice";
import type { GridLevel, PinOffset } from "@/features/grid/model";
import type { PlanTexts } from "@/features/grid/plan/plan-map";
import type { LevelOption, SpacingOption } from "@/features/grid/plan/shape-controls";
import type { SuggestConfig } from "@/features/keyword-suggestions/chips";

import type { PreviewResult } from "./actions";

export type CampaignFormTexts = {
  business: string;
  inactiveBusiness: string;
  inactiveHint: string;
  keywords: string;
  keywordsHint: string;
  keywordsCount: string;
  shapeTitle: string;
  size: string;
  sizeValue: string;
  spacing: string;
  levelTitle: string;
  scheduleTitle: string;
  frequency: string;
  weekday: string;
  hour: string;
  timeZoneHint: string;
  runNow: string;
  runNowHint: string;
  costPerRun: string;
  costPerMonth: string;
  costRegular: string;
  balance: string;
  save: string;
  saving: string;
  cancel: string;
  noMap: string;
  loadingMap: string;
  errors: Record<string, string>;
  frequencies: Record<"weekly" | "biweekly" | "monthly", string>;
  weekdays: string[];
};

export type CampaignFormValue = {
  id?: string;
  profileId: string;
  keywords: string[];
  size: number;
  spacing: SpacingMeters;
  pins: PinOffset[] | null;
  level: GridLevel;
  center: Center | null;
  frequency: "weekly" | "biweekly" | "monthly";
  weekday: number;
  hour: number;
  timeZone: string;
  language: string;
};

export type CampaignSetup = {
  t: CampaignFormTexts;
  planTexts: PlanTexts;
  initial: CampaignFormValue;
  profiles: ReadonlyArray<{ id: string; name: string; city: string | null; inactive?: true }>;
  place: PreviewResult;
  sizes: readonly number[];
  spacings: readonly SpacingOption[];
  levels: readonly LevelOption[];
  runsPerMonth: Record<"weekly" | "biweekly" | "monthly", number>;
  balance: string;
  hours: readonly string[];
  lang: string;
  suggest?: SuggestConfig;
};

export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => (key in values ? String(values[key]) : whole));
}
