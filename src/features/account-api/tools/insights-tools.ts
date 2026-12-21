import "server-only";

import { z } from "zod";

import { withConnection } from "@/features/connections/accounts";
import { isTokenFailure } from "@/features/connections/types";
import { readLocationHistory, readStoredTrends, syncLocation } from "@/features/insights/history-store";
import { performanceClient, PerformanceError } from "@/platform/google-business/performance-api";
import { prisma } from "@/platform/db/prisma";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { searchTermTrends, trendsView } from "@/features/account-api/insights-views";
import { insightsTotals, totalsView } from "./profile-tools";
import { accountProfile, profileId, profileRef } from "@/features/account-api/shared";

const HISTORY_MONTHS = [3, 6, 12, 18] as const;
const LOCATION = /^accounts\/[\w-]+\/locations\/[\w-]+$/;
const dropped = (e: unknown) => isTokenFailure(e) || (e instanceof PerformanceError && e.code === "token");

async function refresh(accountId: string, location: string): Promise<boolean> {
  const connection = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } });
  if (!connection?.validatedAt) return false;
  try {
    await withConnection(accountId, "GOOGLE_BUSINESS", (con) => syncLocation(accountId, location, performanceClient({ token: con.token, local: location }), new Date(), { maxMonths: 6 }), dropped);
    return true;
  } catch {
    return false;
  }
}

const getInsightsHistory = defineAction({
  name: "get_insights_history",
  description:
    "Stored Google Business performance of a profile, month by month, for the last 3, 6, 12 or 18 full months, and its rising and falling search terms (the last 3 full months against the 3 before). Free. Every daily figure and monthly search term count read from Google is kept, and a daily job adds the rest, so the history goes back further than Google's own window as time passes. The call first reads what is new from Google when the account is connected.",
  scope: "read",
  method: "GET",
  path: "/insights/history",
  input: z.object({
    profile_id: profileId,
    months: z.coerce
      .number()
      .int()
      .refine((value) => (HISTORY_MONTHS as readonly number[]).includes(value), { message: "months must be 3, 6, 12 or 18" })
      .default(12)
      .meta({ enum: [...HISTORY_MONTHS] })
      .describe("Full months to return: 3, 6, 12 or 18."),
  }),
  output: z.object({
    profile: profileRef,
    linked: z.boolean().describe("false when the profile is not linked to a Google business; nothing is stored for it then."),
    refreshed: z.boolean().describe("true when new data was read from Google during this call."),
    storedSince: z.string().nullable().describe("First day stored, YYYY-MM-DD. null when nothing is stored yet."),
    months: z.array(insightsTotals.extend({ month: z.string().describe("YYYY-MM."), days: z.number().describe("Days stored in that month.") })).describe("Oldest first. Months with nothing stored are left out."),
    searchTermTrends,
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const row = await prisma.googleProfile.findFirst({ where: { id: profile.id, accountId }, select: { googleLocation: true } });
    const location = row?.googleLocation && LOCATION.test(row.googleLocation) ? row.googleLocation : null;
    const ref = { id: profile.id, name: profile.name };
    const months = Number(args.months);
    if (!location) return { profile: ref, linked: false, refreshed: false, storedSince: null, months: [], searchTermTrends: trendsView(await readStoredTrends(accountId, "", new Date())) };
    const refreshed = await refresh(accountId, location);
    const [stored, trends] = await Promise.all([readLocationHistory(accountId, location, months), readStoredTrends(accountId, location)]);
    return {
      profile: ref,
      linked: true,
      refreshed,
      storedSince: stored.since,
      months: stored.months.map((m) => ({ month: m.month, days: m.days, ...totalsView(m.totals) })),
      searchTermTrends: trendsView(trends),
    };
  },
});

export const INSIGHTS_ACTIONS: AccountAction[] = [getInsightsHistory];
