import "server-only";

import { readAccountLocations } from "@/features/agency/locations-store";
import { aiGridReportRuns } from "@/features/ai-grid/report-store";
import { chartReadings } from "@/features/health/history";
import { latestReadings, readLatestMaps, readMaps, readPerformance } from "@/features/home/dashboard-data";
import { healthTrend, type HealthTrend, type KeywordMap, type Performance } from "@/features/home/dashboard-model";
import { isShareToken, newShareToken } from "@/features/reports/shared-report/share-token";
import { db } from "@/platform/db/db";

import { openLocation, readClientName, readProfileIds, summaryOf, type ClientInputError, type PanelLocation, type ScoreSummary } from "./model";

export type ClientView = {
  id: string;
  name: string;
  token: string | null;
  sharedAt: Date | null;
  createdAt: Date;
  locations: Array<{ id: string; name: string; city: string | null }>;
};

export type ClientSaveResult = { ok: true; client: ClientView } | { ok: false; code: ClientInputError | "missing" };

export type PanelDetail = {
  location: PanelLocation;
  maps: KeywordMap[];
  performance: Performance | null;
  health: HealthTrend | null;
  report: { token: string; period: string } | null;
  ai: { percent: number; prompt: string; top: { name: string; percent: number } | null } | null;
};

export type ClientPanel = { accountId: string; name: string; locations: PanelLocation[]; open: PanelDetail | null };

async function ownProfiles(accountId: string, ids: readonly string[]): Promise<string[]> {
  if (!ids.length) return [];
  const rows = await db.googleProfile.findMany({ where: { accountId, active: true, id: { in: [...ids] } }, select: { id: true } });
  const found = new Set(rows.map((r) => r.id));
  return ids.filter((id) => found.has(id));
}

async function views(accountId: string, where: { id?: string } = {}): Promise<ClientView[]> {
  const clients = await db.agencyClient.findMany({ where: { accountId, ...where }, orderBy: [{ name: "asc" }, { createdAt: "asc" }], include: { locations: { where: { accountId }, select: { profileId: true } } } });
  const ids = [...new Set(clients.flatMap((c) => c.locations.map((l) => l.profileId)))];
  const profiles = ids.length ? await db.googleProfile.findMany({ where: { accountId, active: true, id: { in: ids } }, orderBy: { name: "asc" }, select: { id: true, name: true, city: true } }) : [];
  return clients.map((c) => {
    const chosen = new Set(c.locations.map((l) => l.profileId));
    return { id: c.id, name: c.name, token: c.shareToken, sharedAt: c.sharedAt, createdAt: c.createdAt, locations: profiles.filter((p) => chosen.has(p.id)) };
  });
}

export async function listClients(accountId: string): Promise<ClientView[]> {
  return views(accountId);
}

export async function readClient(accountId: string, id: string): Promise<ClientView | null> {
  return (await views(accountId, { id }))[0] ?? null;
}

export async function createClient(accountId: string, input: { name: unknown; profileIds: unknown }): Promise<ClientSaveResult> {
  const name = readClientName(input.name);
  if (!name) return { ok: false, code: "name" };
  const profileIds = await ownProfiles(accountId, readProfileIds(input.profileIds));
  if (!profileIds.length) return { ok: false, code: "locations" };
  const created = await db.agencyClient.create({ data: { accountId, name, locations: { create: profileIds.map((profileId) => ({ accountId, profileId })) } } });
  const client = await readClient(accountId, created.id);
  return client ? { ok: true, client } : { ok: false, code: "missing" };
}

export async function updateClient(accountId: string, id: string, input: { name?: unknown; profileIds?: unknown }): Promise<ClientSaveResult> {
  const current = await db.agencyClient.findFirst({ where: { id, accountId }, select: { id: true } });
  if (!current) return { ok: false, code: "missing" };
  const name = input.name === undefined ? undefined : readClientName(input.name);
  if (name === null) return { ok: false, code: "name" };
  const profileIds = input.profileIds === undefined ? undefined : await ownProfiles(accountId, readProfileIds(input.profileIds));
  if (profileIds && !profileIds.length) return { ok: false, code: "locations" };
  await db.$transaction(async (tx) => {
    if (name) await tx.agencyClient.update({ where: { id }, data: { name } });
    if (profileIds) {
      await tx.agencyClientLocation.deleteMany({ where: { clientId: id } });
      await tx.agencyClientLocation.createMany({ data: profileIds.map((profileId) => ({ clientId: id, accountId, profileId })) });
      await tx.agencyClient.update({ where: { id }, data: { updatedAt: new Date() } });
    }
  });
  const client = await readClient(accountId, id);
  return client ? { ok: true, client } : { ok: false, code: "missing" };
}

export async function deleteClient(accountId: string, id: string): Promise<boolean> {
  const removed = await db.agencyClient.deleteMany({ where: { id, accountId } });
  return removed.count === 1;
}

export async function shareClient(accountId: string, id: string, mint: () => string = newShareToken): Promise<string | null> {
  const current = await db.agencyClient.findFirst({ where: { id, accountId }, select: { shareToken: true } });
  if (!current) return null;
  if (current.shareToken) return current.shareToken;
  const token = mint();
  const saved = await db.agencyClient.updateMany({ where: { id, accountId, shareToken: null }, data: { shareToken: token, sharedAt: new Date() } });
  if (saved.count === 1) return token;
  return (await db.agencyClient.findFirst({ where: { id, accountId }, select: { shareToken: true } }))?.shareToken ?? null;
}

export async function revokeClient(accountId: string, id: string): Promise<boolean> {
  const saved = await db.agencyClient.updateMany({ where: { id, accountId }, data: { shareToken: null, sharedAt: null } });
  return saved.count === 1;
}

async function latestAiGrid(accountId: string, profileId: string, business: string): Promise<PanelDetail["ai"]> {
  const [run] = await aiGridReportRuns(accountId, profileId, business, new Date(), 1);
  if (!run) return null;
  const top = run.competitors.find((competitor) => !competitor.you) ?? null;
  return { percent: run.saiv, prompt: run.prompt, top: top ? { name: top.name, percent: top.percent } : null };
}

async function panelLocations(accountId: string, profileIds: readonly string[]): Promise<PanelLocation[]> {
  if (!profileIds.length) return [];
  const [rows, maps] = await Promise.all([readAccountLocations(accountId, false, { id: { in: [...profileIds] } }), latestReadings(accountId, profileIds).then((readings) => readLatestMaps(accountId, readings))]);
  return rows
    .map((row) => {
      const map = maps.get(row.id);
      return {
        id: row.id,
        name: row.nome,
        city: row.cidade,
        category: row.categoria,
        health: row.saude,
        rating: row.rating,
        reviews: row.reviewCount,
        map: map ? { keyword: map.keyword, percent: map.readings[0].top3Percent, readAt: map.readings[0].readAt } : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function panelDetail(accountId: string, location: PanelLocation): Promise<PanelDetail> {
  const profile = await db.googleProfile.findFirst({ where: { accountId, id: location.id }, select: { googleLocation: true } });
  const [maps, performance, health, report, ai] = await Promise.all([
    readMaps(accountId, location.id),
    profile?.googleLocation ? readPerformance(accountId, profile.googleLocation) : null,
    chartReadings(accountId, location.id),
    db.clientReport.findFirst({ where: { accountId, profileId: location.id }, orderBy: [{ period: "desc" }, { createdAt: "desc" }], select: { token: true, period: true } }),
    latestAiGrid(accountId, location.id, location.name),
  ]);
  return { location, maps, performance, health: healthTrend(health), report, ai };
}

export async function clientPanel(token: unknown, wantedLocation?: unknown): Promise<ClientPanel | null> {
  if (!isShareToken(token)) return null;
  const client = await db.agencyClient.findUnique({ where: { shareToken: token }, include: { locations: { select: { profileId: true, accountId: true } } } });
  if (!client || client.shareToken !== token) return null;
  const profileIds = client.locations.filter((l) => l.accountId === client.accountId).map((l) => l.profileId);
  const locations = await panelLocations(client.accountId, profileIds);
  const open = openLocation(locations, wantedLocation);
  return { accountId: client.accountId, name: client.name, locations, open: open ? await panelDetail(client.accountId, open) : null };
}

export async function sharedClientName(token: unknown): Promise<{ accountId: string; name: string } | null> {
  if (!isShareToken(token)) return null;
  return db.agencyClient.findUnique({ where: { shareToken: token }, select: { accountId: true, name: true } });
}

export type ClientCardData = { client: ClientView; summary: ScoreSummary; map: KeywordMap | null };

export async function clientCards(accountId: string): Promise<ClientCardData[]> {
  const clients = await listClients(accountId);
  const ids = [...new Set(clients.flatMap((client) => client.locations.map((location) => location.id)))];
  if (!ids.length) return clients.map((client) => ({ client, summary: summaryOf([]), map: null }));
  const [rows, readings] = await Promise.all([readAccountLocations(accountId, false, { id: { in: ids } }), latestReadings(accountId, ids)]);
  const scores = new Map(rows.map((row) => [row.id, { health: row.saude, rating: row.rating, reviews: row.reviewCount }]));
  const newest = new Map(clients.map((client) => [client.id, readings.find((reading) => client.locations.some((location) => location.id === reading.profileId))]));
  const maps = await readLatestMaps(accountId, [...new Set([...newest.values()].filter((reading) => reading !== undefined))]);
  return clients.map((client) => ({
    client,
    summary: summaryOf(client.locations.flatMap((location) => scores.get(location.id) ?? [])),
    map: maps.get(newest.get(client.id)?.profileId ?? "") ?? null,
  }));
}
