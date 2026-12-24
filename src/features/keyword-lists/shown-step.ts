import "server-only";

import { getLocale, getTranslations } from "next-intl/server";

import { startGridHref } from "@/features/keywords/grid";

import type { ShownStep } from "./list-editor-setup";
import type { NextStep } from "./overview";

export async function shownStep(step: NextStep, listId: string): Promise<ShownStep> {
  const [t, locale] = await Promise.all([getTranslations("app.keywordLists.step"), getLocale()]);
  if (step.kind === "volume") return { title: t("volume.title"), text: t("volume.text"), action: "volume" };
  if (step.kind === "schedule") {
    return { title: t("schedule.title"), text: t("schedule.text"), action: { label: t("schedule.action"), href: `/app/grid/scheduled/new?list=${encodeURIComponent(listId)}` } };
  }
  const { keyword, volume } = step.item;
  const searches = volume ? new Intl.NumberFormat(locale).format(volume) : null;
  if (step.kind === "measure") {
    return { title: t("measure.title"), text: t(searches ? "measure.text" : "measure.textPlain", { keyword }), action: { label: t("measure.action"), href: startGridHref({ palavra: keyword }) } };
  }
  const { rank, readingId } = step.position;
  const place = rank === null ? t("improve.outside") : t("improve.rank", { rank });
  const text = searches ? `${t("improve.searches", { searches })} ${place}` : place;
  return { title: t("improve.title", { keyword }), text, action: { label: t("improve.action"), href: `/app/grid?leitura=${encodeURIComponent(readingId)}` } };
}
