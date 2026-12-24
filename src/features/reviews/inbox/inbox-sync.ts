import "server-only";

import type { ProfileReviews } from "@/features/alerts/service";
import { ConnectionError, isTokenFailure } from "@/features/connections/types";
import { LocalPostsError, type GoogleErrorCode } from "@/platform/google-business/local-posts-api";
import { withLocationsGoogle, type LocationsGoogle } from "@/platform/google-business/replies";
import { reportJobError } from "@/platform/observability/jobs";

import { reviewsToAlert } from "../sync/auto-sync-model";
import type { InboxProfile } from "./inbox";
import { inboxProfiles, markSyncFailed, markSynced, storeReviews, syncMarks } from "./inbox-store";
import { backoffUntil, dueLocations, sharedPacer, type Pacer } from "../sync/throttle";

export type OpenGoogle = <T>(accountId: string, run: (google: LocationsGoogle) => Promise<T>) => Promise<T>;

export type NewReviews = (accountId: string, found: ProfileReviews[]) => Promise<unknown>;

export type SyncDeps = { open: OpenGoogle; pace: Pacer; now: () => Date; notify?: NewReviews };

async function alertNew(accountId: string, found: ProfileReviews[]): Promise<void> {
  const { alertNewReviews } = await import("@/features/alerts/service");
  await alertNewReviews(accountId, found);
}

export const realSyncDeps = (): SyncDeps => ({ open: withLocationsGoogle, pace: sharedPacer(), now: () => new Date(), notify: alertNew });

export type LocationOutcome = {
  profileId: string;
  name: string;
  location: string;
  status: "synced" | "waiting" | "failed" | "stopped";
  reviews: number | null;
  error: GoogleErrorCode | null;
  until: string | null;
};

export type SyncSummary = { ok: true; synced: number; reviews: number; locations: LocationOutcome[] } | { ok: false; codigo: "sem_perfil" | `g_${GoogleErrorCode}` };

class StopRun extends Error {
  constructor(readonly code: GoogleErrorCode) {
    super(code);
  }
}

export function unexpected(error: unknown): boolean {
  return !(error instanceof LocalPostsError) && !(error instanceof StopRun) && !(error instanceof ConnectionError) && !isTokenFailure(error);
}

function googleCode(error: unknown): GoogleErrorCode {
  if (error instanceof LocalPostsError) return error.codigo;
  if (isTokenFailure(error) || error instanceof ConnectionError) return "token";
  return "indisponivel";
}

function outcome(profile: InboxProfile, status: LocationOutcome["status"], extra: Partial<LocationOutcome> = {}): LocationOutcome {
  return { profileId: profile.id, name: profile.name, location: profile.location, status, reviews: null, error: null, until: null, ...extra };
}

export type SyncOptions = { force?: boolean; allowed?: readonly string[] | null; profileId?: string | null; freshMs?: number; job?: string };

async function announce(deps: SyncDeps, accountId: string, found: ProfileReviews[]): Promise<void> {
  if (!found.length || !deps.notify) return;
  try {
    await deps.notify(accountId, found);
  } catch (error) {
    console.error(`[reviews] new review alert failed: ${error instanceof Error ? error.name : "error"}`);
  }
}

export async function syncInbox(accountId: string, options: SyncOptions = {}, deps: SyncDeps = realSyncDeps()): Promise<SyncSummary> {
  const visible = await inboxProfiles(accountId, options.allowed ?? null);
  const profiles = options.profileId ? visible.filter((profile) => profile.id === options.profileId) : visible;
  if (!profiles.length) return { ok: false, codigo: "sem_perfil" };
  const byLocation = new Map<string, InboxProfile>();
  for (const profile of profiles) if (!byLocation.has(profile.location)) byLocation.set(profile.location, profile);
  const targets = [...byLocation.values()];
  const now = deps.now();
  const marks = await syncMarks(accountId);
  const { due, waiting } = dueLocations(targets, marks, now, { force: options.force, freshMs: options.freshMs });
  const results = new Map<string, LocationOutcome>();
  for (const item of waiting) results.set(item.location, outcome(item, "waiting", { until: item.until.toISOString() }));
  if (due.length) {
    const found: ProfileReviews[] = [];
    try {
      await deps.open(accountId, async (google) => {
        let stopped: GoogleErrorCode | null = null;
        for (const profile of due) {
          if (stopped) {
            results.set(profile.location, outcome(profile, "stopped", { error: stopped }));
            continue;
          }
          await deps.pace.wait(profile.location);
          try {
            const reviews = await google.list(profile.location);
            const at = deps.now();
            const created = await storeReviews(accountId, profile.location, reviews, at);
            await markSynced(accountId, profile.location, reviews.length, at);
            const fresh = reviewsToAlert(created, marks.get(profile.location)?.lastSyncAt ?? null);
            if (fresh.length) found.push({ profile, reviews: fresh });
            results.set(profile.location, outcome(profile, "synced", { reviews: reviews.length }));
          } catch (error) {
            if (unexpected(error)) await reportJobError(options.job ?? "review-sync", error, { accountId });
            const code = googleCode(error);
            if (code === "token") throw new StopRun(code);
            const until = await markSyncFailed(accountId, profile.location, code, (failures) => backoffUntil(failures, deps.now()));
            results.set(profile.location, outcome(profile, "failed", { error: code, until: until.toISOString() }));
            if (code === "limite") stopped = code;
          }
        }
      });
    } catch (error) {
      if (unexpected(error)) await reportJobError(options.job ?? "review-sync", error, { accountId });
      return { ok: false, codigo: `g_${error instanceof StopRun ? error.code : googleCode(error)}` };
    } finally {
      await announce(deps, accountId, found);
    }
  }
  const locations = targets.map((profile) => results.get(profile.location) ?? outcome(profile, "waiting"));
  const synced = locations.filter((item) => item.status === "synced");
  return { ok: true, synced: synced.length, reviews: synced.reduce((sum, item) => sum + (item.reviews ?? 0), 0), locations };
}
