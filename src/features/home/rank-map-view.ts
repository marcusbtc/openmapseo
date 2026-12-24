import type { getTranslations } from "next-intl/server";

import { formatDate } from "@/platform/i18n/dates";

import { mapChange, type KeywordMap } from "./dashboard-model";
import type { StageView } from "./map-stage";
import type { RankMapView } from "./rank-map";
import { stepsFrom, streetMap } from "./street-map";

export type DashboardT = Awaited<ReturnType<typeof getTranslations<"app.dashboard">>>;

export const shortDay = (locale: string) => (date: Date) => formatDate(date, locale, { day: "numeric", month: "short" }).replace(/ de |\.$/g, (match) => (match === "." ? "" : " "));

export function stageOf({ center, business, spacing, size }: Pick<KeywordMap, "center" | "business" | "spacing" | "size">): StageView {
  if (!center) return { size, street: null, home: { x: 0, y: 0 } };
  return { size, street: streetMap(center, spacing, size), home: business ? stepsFrom(center, business, spacing) : { x: 0, y: 0 } };
}

export function rankMapView(map: KeywordMap, t: DashboardT, day: (date: Date) => string, next: RankMapView["next"]): RankMapView {
  const change = mapChange(map);
  const direction = !change || !change.points ? "same" : change.points > 0 ? "up" : "down";
  const latestNote = !change ? t("mapFirst", { date: day(map.readings[0].readAt) }) : change.points ? t("pointsSince", { n: Math.abs(change.points), date: day(change.since) }) : t("sameSince", { date: day(change.since) });
  return {
    keyword: map.keyword,
    stage: stageOf(map),
    next,
    readings: map.readings.map((reading, index) => ({
      id: reading.id,
      day: day(reading.readAt),
      percent: `${reading.top3Percent}%`,
      pins: reading.pins,
      bands: reading.bands,
      note: index ? t("mapOlder", { date: day(reading.readAt) }) : latestNote,
      direction: index ? "same" : direction,
    })),
  };
}
