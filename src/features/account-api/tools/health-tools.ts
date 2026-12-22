import "server-only";

import { z } from "zod";

import { readHealthState, readAccountProfile, readProfileById } from "@/features/health/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { charge, idempotencyKey, isoDate, keyOf, profileId, profileIdOf, profileRef, unwrap } from "@/features/account-api/shared";

export const healthData = z
  .object({
    placeId: z.string(),
    name: z.string(),
    claimed: z.boolean().nullable(),
    primaryCategory: z.string().nullable(),
    additionalCategories: z.array(z.string()),
    description: z.string().nullable(),
    phone: z.string().nullable(),
    site: z.string().nullable(),
    daysWithHours: z.number().describe("Days of the week with opening hours, 0 to 7."),
    fullAddress: z.boolean(),
    photoCount: z.number(),
    hasCover: z.boolean(),
    googleRating: z.number().nullable(),
    reviewCount: z.number(),
    attributes: z.array(z.string()),
    services: z.array(z.string()),
  })
  .describe("Public profile data read from Google at that time.");

const getHealth = defineAction({
  name: "get_health",
  description: "Health readings of a profile: score from 0 to 100 and the profile data read each time. The last 12 readings, oldest first.",
  scope: "read",
  method: "GET",
  path: "/health",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: profileRef, readings: z.array(z.object({ readAt: isoDate, score: z.number().describe("0 to 100."), data: healthData.nullable() })) }),
  async run({ accountId }, args) {
    const state = await readHealthState(accountId, await profileIdOf(accountId, args));
    return {
      profile: state.profile ? { id: state.profile.id, name: state.profile.name } : null,
      readings: state.readings.slice(-12).map((r) => ({ readAt: r.readAt.toISOString(), score: r.nota, data: r.profile })),
    };
  },
});

const runHealth = defineAction({
  name: "run_health",
  description: `Read the profile's health now. Costs ${priceOf("saude")}. ${PRICE_NOTE} Returns the score; read the detail with get_health.`,
  scope: "run",
  method: "POST",
  path: "/health",
  idempotency: "native",
  input: z.object({ profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ score: z.number().describe("0 to 100."), ...charge }),
  async run({ accountId }, args) {
    const key = keyOf(args);
    const done = unwrap(typeof args.profile_id === "string" ? await readProfileById(accountId, args.profile_id, key) : await readAccountProfile(accountId, key));
    return { score: done.nota, creditsCharged: done.charged, repeated: done.repetida };
  },
});

export const HEALTH_ACTIONS: AccountAction[] = [getHealth, runHealth];
