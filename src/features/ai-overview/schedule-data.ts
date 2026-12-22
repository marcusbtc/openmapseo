import type { getTranslations } from "next-intl/server";

import type { ScheduleData } from "@/features/ai-overview/schedule-panel";
import type { AiScheduleView } from "@/features/ai-overview/schedule-store";
import { hourLabel, weekdayNames } from "@/features/campaigns/campaigns-screen";

type CampaignTexts = Awaited<ReturnType<typeof getTranslations<"app.campaigns">>>;

export function scheduleData(saved: AiScheduleView, { tc, locale, day }: { tc: CampaignTexts; locale: string; day: Intl.DateTimeFormat }): ScheduleData {
  const zoned = (date: Date, timeZone: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone }).format(date);
  return {
    searches: saved.searches,
    engines: saved.engines,
    country: saved.country,
    frequency: saved.schedule.frequency,
    weekday: saved.schedule.weekday,
    hour: saved.schedule.hour,
    timeZone: saved.schedule.timeZone,
    active: saved.active,
    next: zoned(saved.nextAt, saved.schedule.timeZone),
    when: tc(`when.${saved.schedule.frequency}`, { day: weekdayNames(locale, saved.schedule.frequency === "monthly" ? "long" : "short")[saved.schedule.weekday] ?? "", hour: hourLabel(saved.schedule.hour, locale) }),
    last: saved.lastAt ? zoned(saved.lastAt, saved.schedule.timeZone) : null,
    lastStatus: saved.lastStatus,
    perRun: saved.cost.perRun,
    perMonth: saved.cost.perMonth,
    grid: saved.grid ? { prompt: saved.grid.prompt, size: saved.grid.size } : null,
    history: saved.history.map((h) => ({ round: h.round, at: day.format(h.at), checked: h.checked, cited: h.cited, percent: h.percent, change: h.change })),
  };
}
