import "server-only";

import { z } from "zod";

import type { CompetitorsReading } from "@/features/competitors/model";
import { readCompetitorsState, searchAccountCompetitors } from "@/features/competitors/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { charge, idempotencyKey, isoDate, keyOf, profileId, profileOrMain, unwrap } from "@/features/account-api/shared";

const competitorsRead = {
  term: z.string().describe("The category searched."),
  city: z.string(),
  searched: z.number().describe("Businesses the search returned."),
  you: z.object({ name: z.string(), rank: z.number().nullable().describe("null when the profile was not in the results."), rating: z.number().nullable(), reviewCount: z.number().nullable(), hasSite: z.boolean(), latitude: z.number().nullable(), longitude: z.number().nullable() }),
  competitors: z.array(
    z.object({
      placeId: z.string().describe("Pass it to run_keyword_gap as competitor_place_id."),
      name: z.string(),
      address: z.string().nullable(),
      category: z.string().nullable(),
      rating: z.number().nullable(),
      reviewCount: z.number().nullable(),
      site: z.string().nullable(),
      phone: z.string().nullable(),
      mapsLink: z.string().nullable(),
      latitude: z.number().nullable(),
      longitude: z.number().nullable(),
      rank: z.number(),
    }),
  ),
};

function competitorsView(reading: CompetitorsReading) {
  return {
    term: reading.term,
    city: reading.city,
    searched: reading.searched,
    you: { name: reading.you.name, rank: reading.you.rank, rating: reading.you.rating, reviewCount: reading.you.reviewCount, hasSite: reading.you.hasSite, latitude: reading.you.latitude, longitude: reading.you.longitude },
    competitors: reading.competitors.map((c) => ({ placeId: c.placeId, name: c.name, address: c.address, category: c.category, rating: c.rating, reviewCount: c.reviewCount, site: c.site, phone: c.phone, mapsLink: c.mapsLink, latitude: c.latitude, longitude: c.longitude, rank: c.rank })),
  };
}

const getCompetitors = defineAction({
  name: "get_competitors",
  description: "The latest competitor read of a profile: where it ranks for its category in its city and the top businesses around it.",
  scope: "read",
  method: "GET",
  path: "/competitors",
  input: z.object({ profile_id: profileId }),
  output: z.object({ credits: z.number().describe("What run_competitors costs."), latest: z.object({ readAt: isoDate, ...competitorsRead }).nullable() }),
  async run({ accountId }, args) {
    const state = await readCompetitorsState(accountId, await profileOrMain(accountId, args));
    return { credits: state.preco, latest: state.ultima ? { readAt: state.ultima.lidaEm.toISOString(), ...competitorsView(state.ultima.leitura) } : null };
  },
});

const runCompetitors = defineAction({
  name: "run_competitors",
  description: `Search a profile's competitors now. Costs ${priceOf("concorrentes")}. ${PRICE_NOTE}`,
  scope: "run",
  method: "POST",
  path: "/competitors",
  idempotency: "native",
  input: z.object({ profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ ...charge, ...competitorsRead }),
  async run({ accountId }, args) {
    const done = unwrap(await searchAccountCompetitors(accountId, keyOf(args), await profileOrMain(accountId, args)));
    return { creditsCharged: done.charged, repeated: done.repetida, ...competitorsView(done.leitura) };
  },
});

export const COMPETITOR_ACTIONS: AccountAction[] = [getCompetitors, runCompetitors];
