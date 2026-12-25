import "server-only";

import { MAIN_FIRST } from "@/features/businesses/main-id";
import { withConnection } from "@/platform/google-connection/connection";
import { isTokenFailure } from "@/platform/google-connection/types";
import { db } from "@/platform/db/db";
import { performanceClient, PerformanceError } from "@/platform/google-business/performance-api";
import { reportJobError } from "@/platform/observability/jobs";

import { syncLocation, type HistoryClient } from "./history-store";

const NETWORK = "GOOGLE_BUSINESS" as const;
const LOCATION = /^accounts\/[\w-]+\/locations\/[\w-]+$/;
const ACCOUNTS_MAX = 500;
const LOCATIONS_PER_ACCOUNT = 25;

export type BackfillDeps = {
  now: () => Date;
  clock: () => number;
  withGoogle: <T>(accountId: string, run: (clientFor: (location: string) => HistoryClient) => Promise<T>) => Promise<T>;
};

export type BackfillOptions = { maxMonths: number; budgetMs: number };

export type BackfillSummary = { accounts: number; locations: number; days: number; months: number; failed: number; stoppedBy: "done" | "budget" };

const dropped = (e: unknown) => isTokenFailure(e) || (e instanceof PerformanceError && e.code === "token");

function liveBackfillDeps(): BackfillDeps {
  return {
    now: () => new Date(),
    clock: () => Date.now(),
    withGoogle: (accountId, run) => withConnection(accountId, NETWORK, (con) => run((location) => performanceClient({ token: con.token, local: location })), dropped),
  };
}

async function locationsOf(accountId: string, connected: string): Promise<string[]> {
  const profiles = await db.googleProfile.findMany({ where: { accountId, active: true, googleLocation: { not: null } }, orderBy: MAIN_FIRST, take: LOCATIONS_PER_ACCOUNT * 2, select: { googleLocation: true } });
  const all = [connected, ...profiles.map((p) => p.googleLocation ?? "")].filter((l) => LOCATION.test(l));
  return [...new Set(all)].slice(0, LOCATIONS_PER_ACCOUNT);
}

export async function backfillInsightsHistory(deps: BackfillDeps = liveBackfillDeps(), options: Partial<BackfillOptions> = {}): Promise<BackfillSummary> {
  const settings: BackfillOptions = { maxMonths: 3, budgetMs: 240_000, ...options };
  const started = deps.clock();
  const summary: BackfillSummary = { accounts: 0, locations: 0, days: 0, months: 0, failed: 0, stoppedBy: "done" };
  const connections = await db.connectedAccount.findMany({ where: { network: NETWORK, validatedAt: { not: null } }, orderBy: { validatedAt: "asc" }, take: ACCOUNTS_MAX, select: { accountId: true, externalAccountId: true } });
  for (const connection of connections) {
    if (deps.clock() - started >= settings.budgetMs) {
      summary.stoppedBy = "budget";
      break;
    }
    const locations = await locationsOf(connection.accountId, connection.externalAccountId);
    if (!locations.length) continue;
    summary.accounts += 1;
    try {
      await deps.withGoogle(connection.accountId, async (clientFor) => {
        for (const location of locations) {
          const done = await syncLocation(connection.accountId, location, clientFor(location), deps.now(), { maxMonths: settings.maxMonths });
          summary.locations += 1;
          summary.days += done.days;
          summary.months += done.months;
        }
      });
    } catch (error) {
      summary.failed += 1;
      if (!dropped(error)) await reportJobError("insights-history", error, { accountId: connection.accountId });
    }
  }
  return summary;
}
