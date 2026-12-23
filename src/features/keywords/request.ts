import "server-only";

import { db } from "@/platform/db/db";

import { cityOf, type City, type ResearchRequest } from "./types";
import { addressNeighborhood, commaSeparatedList, MAX_NEIGHBORHOODS } from "./variations";

export type KeywordFields = { service: string; synonyms: string; neighborhoods: string | undefined };

export type KeywordForm = { city: City | null; service: string; synonyms: string; neighborhoods: string; request: ResearchRequest | null };

export async function keywordForm(accountId: string, profileId: string | null, fields: KeywordFields): Promise<KeywordForm> {
  const profile = profileId ? await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { city: true, address: true } }) : null;
  const city = cityOf(profile?.city ?? "");
  const fromAddress = city ? addressNeighborhood(profile?.address, city) : null;
  const neighborhoods = fields.neighborhoods === undefined ? (fromAddress ?? "") : fields.neighborhoods;
  const service = fields.service;
  const request =
    city && service.trim()
      ? { service, perfil: { cidade: city, neighborhoods: commaSeparatedList(neighborhoods, MAX_NEIGHBORHOODS) }, synonyms: commaSeparatedList(fields.synonyms) }
      : null;
  return { city, service, synonyms: fields.synonyms, neighborhoods, request };
}
