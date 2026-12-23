import type { getTranslations } from "next-intl/server";

import { fill, type GridTexts } from "@/features/grid/grid-texts";
import { CENTER_REACH_KM } from "@/features/grid/grid-center";
import { GRID_LEVELS, gridCost, gridRegularCost, listLevelRate, PIN_LIMIT, SPACING_METERS } from "@/features/grid/model";
import type { LevelOption, RunTexts, SpacingOption } from "@/features/grid/run-grid";

type T = Awaited<ReturnType<typeof getTranslations<"app.grid">>>;

export function runOptions({ t, texts, balance, kilometers }: { t: T; texts: GridTexts; balance: number; kilometers: Intl.NumberFormat }): {
  runTexts: RunTexts;
  levels: LevelOption[];
  spacings: SpacingOption[];
} {
  const runTexts = Object.fromEntries(
    (["keyword", "size", "sizeValue", "spacing", "credits", "cost", "balance", "run", "runPins", "runPin", "running", "done", "repeated", "errBalance", "errNoAccess", "errApi", "errDropped", "errNotFound", "errOtherProfile", "errNoLocation", "errInvalid", "errNoProfile", "errBusy", "errNoPermission", "errCenterFar", "topUp", "addCredits", "levelTitle"] as const).map((k) => [k, k === "balance" ? t("balance", { balance }) : k === "errCenterFar" ? fill(texts.errCenterFar, { km: CENTER_REACH_KM }) : texts[k]]),
  ) as RunTexts;
  const counts = Array.from({ length: PIN_LIMIT + 1 }, (_, n) => n);
  const levels = GRID_LEVELS.map((id): LevelOption => ({
    id,
    label: t(`levelOption.${id}`, listLevelRate(id)),
    costByCount: counts.map((n) => (n === 0 ? 0 : gridCost(id, n))),
    regularByCount: counts.map((n) => (n === 0 ? 0 : gridRegularCost(id, n))),
  }));
  const spacings = SPACING_METERS.map((meters): SpacingOption => {
    const km = kilometers.format(meters / 1000);
    return { meters, km, label: fill(texts.spacingValue, { km }) };
  });
  return { runTexts, levels, spacings };
}
