import "server-only";

import { profilesOverview, type ProfilesOverview } from "./all-profiles-model";
import { latestReadings, readLatestMaps, waitingReviewsByProfile } from "./dashboard-data";
import type { HomeProfile } from "./model";

export async function readProfilesOverview(accountId: string, profiles: readonly HomeProfile[]): Promise<ProfilesOverview> {
  const readings = await latestReadings(accountId, profiles.map((profile) => profile.id));
  const [maps, reviews] = await Promise.all([readLatestMaps(accountId, readings), waitingReviewsByProfile(accountId)]);
  return profilesOverview(profiles.map((profile) => ({ profile, map: maps.get(profile.id) ?? null, reviews: reviews.get(profile.id) ?? null })));
}
