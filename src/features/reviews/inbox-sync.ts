import "server-only";

import { ConnectionError, isTokenFailure } from "@/features/connections/types";
import { LocalPostsError, type GoogleErrorCode } from "@/platform/google-business/local-posts-api";
import { withLocationsGoogle, type LocationsGoogle } from "@/platform/google-business/replies";

import type { InboxProfile } from "./inbox";
import { inboxProfiles, markSyncFailed, markSynced, storeReviews, syncMarks } from "./inbox-store";
import { backoffUntil, dueLocations, sharedPacer, type Pacer } from "./throttle";

export type OpenGoogle = <T>(accountId: string, run: (google: LocationsGoogle) => Promise<T>) => Promise<T>;

export type SyncDeps = { open: OpenGoogle; pace: Pacer; now: () => Date };

export const realSyncDeps = (): SyncDeps => ({ open: withLocationsGoogle, pace: sharedPacer(), now: () => new Date() });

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

function googleCode(error: unknown): GoogleErrorCode {
  if (error instanceof LocalPostsError) return error.codigo;
  if (isTokenFailure(error) || error instanceof ConnectionError) return "token";
  return "indisponivel";
}

function outcome(profile: InboxProfile, status: LocationOutcome["status"], extra: Partial<LocationOutcome> = {}): LocationOutcome {
  return { profileId: profile.id, name: profile.name, location: profile.location, status, reviews: null, error: null, until: null, ...extra };
}

export async function syncInbox(accountId: string, options: { force?: boolean; allowed?: readonly string[] | null; profileId?: string | null } = {}, deps: SyncDeps = realSyncDeps()): Promise<SyncSummary> {
  const visible = await inboxProfiles(accountId, options.allowed ?? null);
  const profiles = options.profileId ? visible.filter((profile) => profile.id === options.profileId) : visible;
  if (!profiles.length) return { ok: false, codigo: "sem_perfil" };
  const byLocation = new Map<string, InboxProfile>();
  for (const profile of profiles) if (!byLocation.has(profile.location)) byLocation.set(profile.location, profile);
  const targets = [...byLocation.values()];
  const now = deps.now();
  const { due, waiting } = dueLocations(targets, await syncMarks(accountId), now, { force: options.force });
  const results = new Map<string, LocationOutcome>();
  for (const item of waiting) results.set(item.location, outcome(item, "waiting", { until: item.until.toISOString() }));
  if (due.length) {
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
            await storeReviews(accountId, profile.location, reviews, at);
            await markSynced(accountId, profile.location, reviews.length, at);
            results.set(profile.location, outcome(profile, "synced", { reviews: reviews.length }));
          } catch (error) {
            const code = googleCode(error);
            if (code === "token") throw new StopRun(code);
            const until = await markSyncFailed(accountId, profile.location, code, (failures) => backoffUntil(failures, deps.now()));
            results.set(profile.location, outcome(profile, "failed", { error: code, until: until.toISOString() }));
            if (code === "limite") stopped = code;
          }
        }
      });
    } catch (error) {
      return { ok: false, codigo: `g_${error instanceof StopRun ? error.code : googleCode(error)}` };
    }
  }
  const locations = targets.map((profile) => results.get(profile.location) ?? outcome(profile, "waiting"));
  const synced = locations.filter((item) => item.status === "synced");
  return { ok: true, synced: synced.length, reviews: synced.reduce((sum, item) => sum + (item.reviews ?? 0), 0), locations };
}
