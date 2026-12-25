import "server-only";

import { runQueuedDataForSeo } from "@/platform/dataforseo/queued-call";
import { db } from "@/platform/db/db";
import { readBalance } from "@/features/gbp/balance";
import { refundCharge, spendCredits } from "@/features/gbp/charges";
import { dataForSeoCredentials } from "@/features/engines/store";

import { ORGANIC_QUEUE, QUOTED_SERP_COST_MICRO, measurableDomain, isDevice, isCountry, buildRows, parseExtra, type Device, type CachedReading, type RankRow, type Country } from "./read";
import { countZones, zoneOf, type ZoneCounts } from "./standing";
import { track, type TrackDeps, type TrackResult } from "./track";

type RankProfileScreen = { id: string; name: string; city: string | null; site: string | null; category: string | null };

type RankRun = { run: string; checkedAt: Date; country: Country; device: Device; readItems: number; found: number; zones: ZoneCounts };

export type RankState = {
  profile: RankProfileScreen | null;
  domain: string | null;
  sharedSite: string | null;
  balance: number;
  rows: RankRow[];
  runs: RankRun[];
  latest: { keywords: string[]; country: Country | null; device: Device | null };
  configured: boolean;
};

const MAX_READINGS = 1_000;

export async function readRankState(accountId: string, profileId: string | null): Promise<RankState> {
  const [profile, balance] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: { id: true, name: true, city: true, site: true, category: true } }) : null,
    readBalance(accountId),
  ]);
  const configured = dataForSeoCredentials() !== null;
  const domain = measurableDomain(profile?.site ?? null);
  const sharedSite = !domain && profile?.site?.trim() ? profile.site.trim() : null;
  const empty: RankState = { profile: profile, domain: domain, sharedSite, balance: balance, rows: [], runs: [], latest: { keywords: [], country: null, device: null }, configured };
  if (!profile) return empty;

  const rawItems = await db.organicRank.findMany({ where: { accountId, profileId: profile.id }, orderBy: { doneAt: "desc" }, take: MAX_READINGS });
  if (!rawItems.length) return empty;

  const readings: CachedReading[] = [];
  const perRun = new Map<string, RankRun>();
  for (const b of rawItems) {
    if (b.status !== "ok" || !isCountry(b.country) || !isDevice(b.device)) continue;
    if (domain && b.domain !== domain) continue;
    let extra: unknown = null;
    try {
      extra = b.extraJson ? JSON.parse(b.extraJson) : null;
    } catch {
      extra = null;
    }
    const { title, ahead } = parseExtra(extra);
    readings.push({ keyword: b.keyword, country: b.country, device: b.device, rank: b.position, url: b.url, title, ahead: ahead, checkedAt: b.doneAt });
    const r = perRun.get(b.round) ?? { run: b.round, checkedAt: b.doneAt, country: b.country, device: b.device, readItems: 0, found: 0, zones: countZones([]) };
    r.readItems += 1;
    if (b.position !== null) r.found += 1;
    r.zones[zoneOf(b.position)] += 1;
    perRun.set(b.round, r);
  }

  const latest = rawItems[0];
  const fromLatest = rawItems.filter((b) => b.round === latest.round).sort((a, b) => (a.id < b.id ? -1 : 1));
  return {
    ...empty,
    rows: buildRows(readings),
    runs: [...perRun.values()].slice(0, 12).reverse(),
    latest: {
      keywords: [...new Set(fromLatest.map((b) => b.keyword))],
      country: isCountry(latest.country) ? latest.country : null,
      device: isDevice(latest.device) ? latest.device : null,
    },
  };
}

function storeDeps(accountId: string): TrackDeps {
  return {
    agora: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    async chamar(task) {
      const [result] = await runQueuedDataForSeo(accountId, ORGANIC_QUEUE, [task], QUOTED_SERP_COST_MICRO);
      return result;
    },
    async alreadyRan(account, run) {
      return db.organicRank.count({ where: { accountId: account, round: run } });
    },
    async debitar(account, quantity, reference) {
      const r = await spendCredits(account, "posicaoOrganica", quantity, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
    refund: (account, credits, reference) => refundCharge(account, "posicaoOrganica", credits, reference),
    async gravar(rows) {
      await db.$transaction(
        rows.map((l) =>
          db.organicRank.create({
            data: {
              accountId: l.accountId,
              profileId: l.profileId,
              round: l.run,
              keyword: l.keyword,
              country: l.country,
              device: l.device,
              domain: l.domain,
              status: l.ok ? "ok" : "falhou",
              position: l.reading?.rank ?? null,
              url: l.reading?.url ?? null,
              extraJson: l.reading ? JSON.stringify({ title: l.reading.title, ahead: l.reading.ahead }) : null,
              error: l.error,
              credits: l.creditos,
              costMicroUsd: l.costMicroUsd,
              doneAt: l.checkedAt,
            },
          }),
        ),
      );
    },
  };
}

export async function trackAccount(
  accountId: string,
  request: { perfilId: string; palavras: readonly unknown[]; pais: unknown; dispositivo: unknown; chave: string; confirmedCost: number },
): Promise<TrackResult | { ok: false; codigo: "sem_perfil" | "sem_site" }> {
  const profile = await db.googleProfile.findFirst({
    where: { accountId, active: true, id: request.perfilId },
    select: { id: true, site: true },
  });
  if (!profile) return { ok: false, codigo: "sem_perfil" };
  const domain = measurableDomain(profile.site);
  if (!domain) return { ok: false, codigo: "sem_site" };
  if (!isCountry(request.pais) || !isDevice(request.dispositivo)) return { ok: false, codigo: "invalido" };
  return track(
    { accountId, perfil: { id: profile.id, site: domain }, palavras: request.palavras, pais: request.pais, dispositivo: request.dispositivo, chave: request.chave, confirmedCost: request.confirmedCost },
    storeDeps(accountId),
  );
}
