import "server-only";

import { z } from "zod";

import { POSITION_SOURCES } from "@/features/grid/center";
import { CENTER_REACH_KM, centerDistanceKm, withinReach } from "@/features/grid/grid-center";
import { previewPlace } from "@/features/grid/store";
import { sees } from "@/features/team/roles";
import { addressLookup } from "@/platform/geocode/address";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { keyOwner } from "@/features/account-api/owner";
import { accountProfile, fail, profileId, profileRef } from "@/features/account-api/shared";

const ROUND = 1_000_000;
const round = (value: number) => Math.round(value * ROUND) / ROUND;

const findGridCenter = defineAction({
  name: "find_grid_center",
  description: `Where a rank grid centres, as the map in the grid and campaign screens shows it. Without address: the business position of the profile, the default centre of run_grid and create_campaign. With address: its coordinates, to pass as center to run_grid or create_campaign, and whether it is within the ${CENTER_REACH_KM} km a grid centre may move from the business. Free.`,
  scope: "read",
  method: "GET",
  path: "/grid-center",
  input: z.object({
    address: z.string().trim().min(3).max(300).optional().describe("Street address, neighbourhood or place to centre on. Omit for the business itself."),
    profile_id: profileId,
  }),
  output: z.object({
    profile: profileRef,
    center: z.object({ latitude: z.number(), longitude: z.number() }),
    source: z.enum([...POSITION_SOURCES, "search"]).describe("exact: Google's pin of the business. address: its street address. city: the centre of its city, when nothing better was found. search: the address sent."),
    address: z.string().nullable().describe("The business address, or the address sent."),
    distanceKm: z.number().nullable().describe("Distance from the business. null when the business has no position."),
    withinReach: z.boolean().describe(`true when the centre may be used: within ${CENTER_REACH_KM} km of the business.`),
  }),
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    const owner = await keyOwner(context);
    if (owner && !sees(owner.profiles, profile.id)) throw new AccountApiError(403, "forbidden", "The person who created this key may not see this profile.");
    const place = await previewPlace(context.accountId, profile.id);
    const business = place.position ? { latitude: place.position.latitude, longitude: place.position.longitude } : null;
    const ref = { id: profile.id, name: profile.name };
    if (typeof args.address !== "string") {
      if (!business || !place.position) return fail("sem_local");
      return { profile: ref, center: { latitude: round(business.latitude), longitude: round(business.longitude) }, source: place.position.source, address: place.address, distanceKm: 0, withinReach: true };
    }
    const found = await addressLookup(args.address);
    if (found.status === "failed") throw new AccountApiError(502, "lookup_failed", "The address search did not answer. Try again, or send center with coordinates.");
    if (found.status === "empty") throw new AccountApiError(404, "address_not_found", "No place matches this address. Add the city, or send center with coordinates.");
    const center = { latitude: round(found.center.latitude), longitude: round(found.center.longitude) };
    return {
      profile: ref,
      center,
      source: "search" as const,
      address: args.address,
      distanceKm: business ? Math.round(centerDistanceKm(business, center) * 10) / 10 : null,
      withinReach: business ? withinReach(business, center) : false,
    };
  },
});

export const GRID_CENTER_ACTIONS: AccountAction[] = [findGridCenter];
