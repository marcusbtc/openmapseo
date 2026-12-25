import "server-only";

import { db } from "@/platform/db/db";
import type { Center } from "@/features/grid/model";
import { refundCharge, spendCredits } from "@/features/gbp/record";
import { quote } from "@/features/gbp/prices";
import { dataForSeoCredentials } from "@/features/engines/store";
import { microUsd } from "@/features/gbp/money";
import { fillOwnRating } from "@/features/gbp/own-rating";
import { knownOwnRating } from "@/features/gbp/own-rating-store";
import { callDataForSeo } from "@/platform/dataforseo/client";

import { searchCompetitors, type CompetitorsTarget, type CompetitorsDeps, type CompetitorsSearchResult } from "./flow";
import { cityLocationCode } from "@/features/keywords/city-location";
import { cityCenter } from "@/platform/geocode/city";
import { mapsSearchRequest, MAPS_SEARCH_COST_MICRO_USD, placesOfFinishedSearch } from "./maps-search";
import { addressCity, PLACES_IN_SEARCH, readReadingJson, type CompetitorsReading, type MapsPlace } from "./model";

export type CompetitorsState = {
  alvo: CompetitorsTarget | null;
  saldo: number;
  preco: number;
  ultima: { lidaEm: Date; leitura: CompetitorsReading } | null;
};

async function accountTarget(accountId: string, profileId: string | null): Promise<CompetitorsTarget | null> {
  if (!profileId) return null;
  const p = await db.googleProfile.findFirst({
    where: { accountId, active: true, id: profileId },
    select: { id: true, name: true, placeId: true, mapsLink: true, ratingHundredths: true, reviewCount: true, updatedAt: true, site: true, category: true, city: true, address: true },
  });
  if (!p) return null;
  const known = await knownOwnRating(accountId, p);
  return {
    id: p.id,
    nome: p.name,
    placeId: p.placeId,
    linkMaps: p.mapsLink,
    nota: known.rating,
    totalAvaliacoes: known.reviewCount,
    site: p.site,
    categoria: p.category,
    cidade: p.city?.trim() || addressCity(p.address),
  };
}

export async function readCompetitorsState(accountId: string, profileId: string | null): Promise<CompetitorsState> {
  const [target, balance] = await Promise.all([accountTarget(accountId, profileId), db.creditBalance.findUnique({ where: { accountId } })]);
  const price = quote("concorrentes");
  if (!target) return { alvo: target, saldo: balance?.balance ?? 0, preco: price, ultima: null };
  const rows = await db.competitorReading.findMany({
    where: { accountId, profileId: target.id },
    orderBy: { readAt: "desc" },
    take: 3,
    select: { readAt: true, dataJson: true },
  });
  let latest: CompetitorsState["ultima"] = null;
  for (const l of rows) {
    const reading = readReadingJson(l.dataJson);
    if (reading) {
      latest = { lidaEm: l.readAt, leitura: { ...reading, you: fillOwnRating(reading.you, { rating: target.nota, reviewCount: target.totalAvaliacoes }) } };
      break;
    }
  }
  return { alvo: target, saldo: balance?.balance ?? 0, preco: price, ultima: latest };
}

function single(e: unknown): boolean {
  if (e && typeof e === "object" && "code" in e && (e as { code: unknown }).code === "P2002") return true;
  const msg = e instanceof Error ? e.message : "";
  return /unique/i.test(msg);
}

async function searchMaps(search: { accountId: string; term: string; city: string; center: Center | null }): Promise<MapsPlace[]> {
  const credentials = dataForSeoCredentials();
  if (!credentials) throw new Error("DataForSEO credentials are not set");
  const center = search.center ?? (await cityCenter("BR", search.city));
  const cityCode = center ? null : await cityLocationCode("BR", search.city);
  const request = mapsSearchRequest({ term: search.term, city: search.city, center, depth: PLACES_IN_SEARCH, cityCode });
  const response = await callDataForSeo(
    { endpoint: request.endpoint, body: request.body, quotedCostMicroUsd: microUsd(MAPS_SEARCH_COST_MICRO_USD) },
    { fetch, access: credentials },
  );
  await db.providerCall.create({
    data: {
      accountId: search.accountId,
      provider: "dataforseo",
      endpoint: request.endpoint,
      costMicroUsd: response.registro.costMicroUsd,
      credits: 0,
      httpStatus: response.registro.statusHttp,
      taskId: response.registro.taskId,
      error: response.registro.error,
    },
  });
  if (!response.registro.ok) throw new Error(`DataForSEO Maps search failed: ${response.registro.error ?? "unknown error"}`);
  return placesOfFinishedSearch(response.body);
}

const deps: CompetitorsDeps = {
  preco: quote("concorrentes"),
  async saldo(accountId) {
    const s = await db.creditBalance.findUnique({ where: { accountId } });
    return s?.balance ?? 0;
  },
  async saved(accountId, reference) {
    const l = await db.competitorReading.findUnique({ where: { accountId_reference: { accountId, reference } }, select: { dataJson: true } });
    return l ? readReadingJson(l.dataJson) : null;
  },
  search: searchMaps,
  async debitar(accountId, reference) {
    const r = await spendCredits(accountId, "concorrentes", 1, reference, { source: "real" });
    return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
  },
  refund: (accountId, credits, reference) => refundCharge(accountId, "concorrentes", credits, reference),
  async gravar(l) {
    try {
      await db.competitorReading.create({
        data: {
          accountId: l.accountId,
          profileId: l.perfilId,
          reference: l.reference,
          term: l.leitura.term,
          city: l.leitura.city,
          dataJson: JSON.stringify(l.leitura),
          credits: l.creditos,
        },
      });
    } catch (e) {
      if (!single(e)) throw e;
    }
  },
};

export async function searchAccountCompetitors(accountId: string, key: string, profileId: string | null): Promise<CompetitorsSearchResult> {
  const target = await accountTarget(accountId, profileId);
  return searchCompetitors({ accountId, alvo: target, chave: key }, deps);
}
