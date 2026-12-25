import { readSchedule, runsPerMonth, type CampaignSchedule } from "@/features/campaigns/model";

import { groupsCost, priceGroups } from "./price-groups";
import { AI_ENGINES, clearSearches, isAiCountry, type AiCountry, type MotorIa } from "./read";

export const AI_FREQUENCIES = ["weekly", "monthly"] as const;
export type AiFrequency = (typeof AI_FREQUENCIES)[number];

export type AiScheduleInput = { searches: string[]; engines: MotorIa[]; country: AiCountry; schedule: CampaignSchedule & { frequency: AiFrequency } };

export type AiScheduleError = "searches" | "engines" | "country" | "frequency" | "weekday" | "hour" | "time_zone";

const ROUND_MARK = "sched-";

export function isAiFrequency(raw: unknown): raw is AiFrequency {
  return typeof raw === "string" && (AI_FREQUENCIES as readonly string[]).includes(raw);
}

export function readAiScheduleInput(raw: { searches?: unknown; engines?: unknown; country?: unknown; frequency?: unknown; weekday?: unknown; hour?: unknown; timeZone?: unknown }): AiScheduleInput | AiScheduleError {
  const searches = clearSearches(Array.isArray(raw.searches) ? raw.searches : []);
  if (!searches.length) return "searches";
  const list = Array.isArray(raw.engines) ? raw.engines : [];
  const engines = AI_ENGINES.filter((m) => list.includes(m));
  if (!engines.length) return "engines";
  if (!isAiCountry(raw.country)) return "country";
  if (!isAiFrequency(raw.frequency)) return "frequency";
  const schedule = readSchedule({ frequency: raw.frequency, weekday: raw.weekday, hour: raw.hour, timeZone: raw.timeZone });
  if (typeof schedule === "string") return schedule === "weekday" || schedule === "hour" || schedule === "time_zone" ? schedule : "frequency";
  return { searches, engines, country: raw.country, schedule: { ...schedule, frequency: raw.frequency } };
}

export function aiScheduleCost(searches: number, engines: readonly MotorIa[], frequency: AiFrequency, extraPerRun = 0): { perRun: number; perMonth: number } {
  const perRun = groupsCost(priceGroups(searches, engines)) + extraPerRun;
  return { perRun, perMonth: Math.ceil(perRun * runsPerMonth(frequency)) };
}

export function scheduleRunKey(scheduleId: string, slotAt: Date): string {
  return `${ROUND_MARK}${Math.floor(slotAt.getTime() / 1000).toString(36)}-${scheduleId.replace(/[^A-Za-z0-9]/g, "").slice(-24)}`;
}

export function isScheduleRound(round: string): boolean {
  return round.slice(round.indexOf(":") + 1).startsWith(ROUND_MARK);
}

export type ScheduleRun = { round: string; at: Date; checked: number; cited: number; failed: number; percent: number | null; change: number | null };

export function scheduleHistory(rows: ReadonlyArray<{ round: string; doneAt: Date; status: string; cited: boolean }>, limit = 24): ScheduleRun[] {
  const byRound = new Map<string, ScheduleRun>();
  for (const row of rows) {
    if (!isScheduleRound(row.round)) continue;
    const run = byRound.get(row.round) ?? { round: row.round, at: row.doneAt, checked: 0, cited: 0, failed: 0, percent: null, change: null };
    if (row.status === "ok") {
      run.checked += 1;
      if (row.cited) run.cited += 1;
    } else run.failed += 1;
    byRound.set(row.round, run);
  }
  const oldestFirst = [...byRound.values()].sort((a, b) => a.at.getTime() - b.at.getTime());
  let previous: number | null = null;
  for (const run of oldestFirst) {
    run.percent = run.checked ? Math.round((run.cited / run.checked) * 100) : null;
    run.change = run.percent !== null && previous !== null ? run.percent - previous : null;
    if (run.percent !== null) previous = run.percent;
  }
  return oldestFirst.reverse().slice(0, limit);
}
