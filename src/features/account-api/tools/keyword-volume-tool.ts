import "server-only";

import { z } from "zod";

import { VOLUME_KEYWORDS_MAX } from "@/features/keyword-suggestions/model";
import { suggestionVolumes } from "@/features/keyword-suggestions/store";
import { onlineMarket } from "@/features/keywords/online";
import { readKeywordVolumes, VOLUME_ITEM } from "@/features/keywords/store";

import { defineAction, type AccountContext } from "@/features/account-api/action";
import { AccountApiError, failure } from "@/features/account-api/failures";
import { requireKeyWriter } from "@/features/account-api/owner";
import { priceOf, PRICE_NOTE } from "@/features/account-api/price-text";
import { accountProfile, country, fail, idempotencyKey, keyOf, profileId, upper } from "@/features/account-api/shared";

export const keywordText = z.string().min(1).max(80);

const VOLUME_ERRORS: Record<string, AccountApiError> = {
  off: new AccountApiError(503, "not_configured", "This server has no data provider configured for this read. Nothing was charged."),
  empty: new AccountApiError(400, "invalid_params", "None of the keywords can be measured: use letters, digits and spaces, up to 80 characters and 10 words."),
  repeat: new AccountApiError(409, "already_charged", "This idempotency_key was already charged. Send a new one to read again."),
  provider: new AccountApiError(502, "provider_failed", "Google Ads did not answer. The credits were returned. Try again."),
  not_found: new AccountApiError(404, "not_found", "Not found."),
};

export function volumeFailure(code: string, balance?: number): never {
  if (code === "balance") throw failure({ ok: false, codigo: "saldo", saldo: balance });
  if (code === "limit" || code === "local" || code === "no_city") return fail(code === "no_city" ? "sem_cidade" : `kw_${code === "limit" ? "limite" : "local"}`);
  throw VOLUME_ERRORS[code] ?? VOLUME_ERRORS.provider!;
}

const volumeRow = z.object({ keyword: z.string(), monthlySearches: z.number().nullable().describe("null when Google Ads has too few searches to show."), cpc: z.number().nullable().describe("Average cost per click in US dollars. null when unknown.") });

async function countryVolumes(context: AccountContext, args: Record<string, unknown>, words: string[]) {
  const code = upper(args.country);
  if (!onlineMarket(code)) return fail("pais_invalido");
  const profile = typeof args.profile_id === "string" ? await accountProfile(context.accountId, args.profile_id) : null;
  if (profile) await requireKeyWriter(context, profile.id);
  return readKeywordVolumes(context.accountId, { country: code }, words, keyOf(args));
}

async function cityVolumes(context: AccountContext, args: Record<string, unknown>, words: string[]) {
  const profile = await accountProfile(context.accountId, args.profile_id);
  await requireKeyWriter(context, profile.id);
  return suggestionVolumes(context.accountId, profile.id, words, keyOf(args));
}

export const getKeywordVolume = defineAction({
  name: "get_keyword_volume",
  description: `Monthly Google Ads search volume and CPC for up to ${VOLUME_KEYWORDS_MAX} keywords, in the city of a profile when Google Ads has it, otherwise the country. Send country, without a profile, to measure a whole country for an online store. One read costs ${priceOf(VOLUME_ITEM)} (keywordVolume in get_credits) whatever the number of keywords; ${PRICE_NOTE} A failed read is refunded and the reads count in the daily keyword limit.`,
  scope: "run",
  method: "POST",
  path: "/keywords/volume",
  idempotency: "replay",
  input: z.object({ keywords: z.array(keywordText).min(1).max(VOLUME_KEYWORDS_MAX), profile_id: profileId, country: country.optional().describe("Two-letter code, for example BR. Omit to measure the profile's city."), idempotency_key: idempotencyKey }),
  output: z.object({ volumeLevel: z.enum(["city", "country"]), keywords: z.array(volumeRow), creditsCharged: z.number() }),
  async run(context, args) {
    const words = (args.keywords as string[]).map(String);
    const done = typeof args.country === "string" ? await countryVolumes(context, args, words) : await cityVolumes(context, args, words);
    if (!done.ok) return volumeFailure(done.code, "balance" in done ? done.balance : undefined);
    return { volumeLevel: done.level, keywords: done.rows.map((r) => ({ keyword: r.keyword, monthlySearches: r.volume, cpc: r.cpc })), creditsCharged: done.charged };
  },
});
