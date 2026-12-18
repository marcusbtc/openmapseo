import { z } from "zod";

import type { Coverage, TermTrend, Trends } from "@/features/insights/history";

export const history = z
  .object({
    storedSince: z.string().nullable().describe("First day stored for this business, YYYY-MM-DD. null before the first read."),
    dataFrom: z.string().describe("First day with data: the earlier of storedSince and the oldest day Google still keeps (about 18 months back)."),
    complete: z.boolean().describe("false when the period starts before dataFrom, so its first days count as zero."),
    previousComplete: z.boolean().describe("false when the period before starts before dataFrom; its comparison is then not like for like."),
  })
  .describe("Where the stored history starts.");

const trend = z.object({
  term: z.string(),
  recent: z.number().describe("Impressions over the last 3 full months. Terms Google reports only as below a threshold count as 0."),
  before: z.number().describe("Impressions over the 3 months before."),
  change: z.number(),
  percent: z.number().nullable().describe("Change in percent. null when before is 0."),
});

export const searchTermTrends = z
  .object({
    recent: z.object({ from: z.string(), to: z.string() }).describe("Months compared, YYYY-MM."),
    before: z.object({ from: z.string(), to: z.string() }),
    ready: z.boolean().describe("false until all 6 months are stored; the lists are empty until then."),
    missingMonths: z.number(),
    rising: z.array(trend).describe("Up to 10 terms with the largest gain."),
    falling: z.array(trend).describe("Up to 10 terms with the largest loss."),
  })
  .describe("Rising and falling search terms: the last 3 full months against the 3 before.");

export function historyView(c: Coverage) {
  return { storedSince: c.since, dataFrom: c.from, complete: c.complete, previousComplete: c.previousComplete };
}

const trendView = (t: TermTrend) => ({ term: t.term, recent: t.recent, before: t.before, change: t.change, percent: t.percent });

export function trendsView(t: Trends) {
  return { recent: t.recent, before: t.before, ready: t.ready, missingMonths: t.missing, rising: t.rising.map(trendView), falling: t.falling.map(trendView) };
}
