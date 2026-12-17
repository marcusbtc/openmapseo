import "server-only";

import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { db } from "@/platform/db/db";
import type { Prisma } from "@/generated/prisma/client";
import { spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";
import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";
import { addressLookup } from "@/platform/geocode/address";
import { cityCenter } from "@/platform/geocode/city";

import {
  DEFAULT_SPACING,
  gridSummary,
  gridSize,
  readOffsets,
  shapeCells,
  shapeKey,
  storedLevel,
  storedSpacing,
  LEVEL_DEPTH,
  LEVEL_PRICE_ITEM,
  type GridLevel,
  type GridPoint,
  type Center,
  type GridSize,
  type PinOffset,
  type SpacingMeters,
} from "./model";
import { keepExactCenter, profileCenter, storedPosition, type CenterDeps, type ProfilePosition } from "./center";
import { storedGridCenter } from "./grid-center";
import { gridMetrics, type GridMetrics } from "./metrics";
import { runPointsQueue } from "./points-queue";
import { runGrid, type Competitor, type DepsGrade, type GridResult } from "./scan";

type GridProfile = { id: string; name: string; city: string | null; placeId: string | null; cid: string | null; category: string | null };

export type GridReadingView = {
  id: string;
  palavra: string;
  tamanho: GridSize;
  level: GridLevel;
  pins: PinOffset[] | null;
  spacing: SpacingMeters;
  center: { latitude: number; longitude: number };
  gridCenter: { latitude: number; longitude: number } | null;
  pontos: GridPoint[];
  concorrentes: Competitor[];
  creditos: number;
  lidaEm: Date;
};

type GridReadingSummary = {
  id: string;
  keyword: string;
  size: number;
  level: GridLevel;
  spacing: SpacingMeters;
  custom: boolean;
  nearAverage: number;
  inTop3: number;
  total: number;
  readAt: Date;
  metrics: GridMetrics;
  gridCenter: Center | null;
};

export type GridState = {
  profile: GridProfile | null;
  perfis: Array<{ id: string; name: string; city: string | null }>;
  balance: number;
  leitura: GridReadingView | null;
  previous: GridReadingSummary[];
};

function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function readPoints(raw: unknown): GridPoint[] | null {
  if (!Array.isArray(raw)) return null;
  const points: GridPoint[] = [];
  for (const p of raw) {
    if (!p || typeof p !== "object") return null;
    const { row, column, latitude, longitude, rank } = p as Record<string, unknown>;
    if (typeof row !== "number" || typeof column !== "number" || typeof latitude !== "number" || typeof longitude !== "number") return null;
    points.push({ row, column, latitude, longitude, rank: typeof rank === "number" ? rank : null });
  }
  return points;
}

function readCompetitors(raw: unknown, total: number): Competitor[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c): Competitor[] => {
    if (!c || typeof c !== "object") return [];
    const r = c as Record<string, unknown>;
    if (typeof r.key !== "string" || typeof r.name !== "string" || !Array.isArray(r.ranks) || r.ranks.length !== total) return [];
    return [
      {
        key: r.key,
        name: r.name,
        category: typeof r.category === "string" ? r.category : null,
        rating: typeof r.rating === "number" ? r.rating : null,
        reviews: typeof r.reviews === "number" ? r.reviews : null,
        ranks: r.ranks.map((p) => (typeof p === "number" ? p : null)),
      },
    ];
  });
}

export function storedRanks(pointsJson: string): Array<{ rank: number | null }> {
  return readPoints(json(pointsJson)) ?? [];
}

export type GridRow = NonNullable<Awaited<ReturnType<typeof db.gridReading.findFirst>>>;

export function storedPins(raw: string | null): PinOffset[] | null | undefined {
  if (raw === null) return null;
  return readOffsets(json(raw)) ?? undefined;
}

export function readingShapeKey(row: { size: number; pinsJson: string | null; spacingMeters: number | null }): string {
  return shapeKey(row.size, storedPins(row.pinsJson) ?? null, storedSpacing(row.spacingMeters));
}

function samePlaces(points: readonly GridPoint[], cells: ReadonlyArray<{ row: number; column: number }>): boolean {
  return points.length === cells.length && points.every((point, i) => point.row === cells[i]!.row && point.column === cells[i]!.column);
}

export function rowView(l: GridRow): GridReadingView | null {
  const size = gridSize(l.size);
  const points = readPoints(json(l.pointsJson));
  const pins = storedPins(l.pinsJson);
  if (!size || !points || pins === undefined || l.latitude === null || l.longitude === null) return null;
  if (pins ? !samePlaces(points, shapeCells({ size, pins })) : points.length !== size * size) return null;
  return {
    id: l.id,
    palavra: l.keyword,
    tamanho: size,
    level: storedLevel(l.level),
    pins,
    spacing: storedSpacing(l.spacingMeters),
    center: { latitude: l.latitude, longitude: l.longitude },
    gridCenter: storedGridCenter(l),
    pontos: points,
    concorrentes: readCompetitors(json(l.competitorsJson), points.length),
    creditos: l.credits,
    lidaEm: l.readAt,
  };
}

export async function readGridState(accountId: string, readingId?: string | null, profileId?: string): Promise<GridState> {
  const [all, balance] = await Promise.all([
    db.googleProfile.findMany({
      where: { accountId, active: true },
      orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
      select: { id: true, name: true, city: true, placeId: true, cid: true, category: true },
    }),
    db.creditBalance.findUnique({ where: { accountId } }),
  ]);
  const profile = (profileId ? all.find((p) => p.id === profileId) : all[0]) ?? null;
  const profiles = all.map((p) => ({ id: p.id, name: p.name, city: p.city }));
  const base = { profile, perfis: profiles, balance: balance?.balance ?? 0 };
  if (!profile) return { ...base, leitura: null, previous: [] };
  const [previous, chosen] = await Promise.all([
    db.gridReading.findMany({
      where: { accountId, profileId: profile.id, source: "real" },
      orderBy: { readAt: "desc" },
      take: 12,
      select: { id: true, keyword: true, size: true, level: true, pinsJson: true, spacingMeters: true, nearAverage: true, inTop3: true, total: true, readAt: true, pointsJson: true, centerLatitude: true, centerLongitude: true },
    }),
    readingId ? db.gridReading.findFirst({ where: { id: readingId, accountId, profileId: profile.id, source: "real" } }) : null,
  ]);
  const row = chosen ?? (previous[0] ? await db.gridReading.findUnique({ where: { id: previous[0].id } }) : null);
  return {
    ...base,
    leitura: row ? rowView(row) : null,
    previous: previous.map(({ pinsJson, spacingMeters, pointsJson, centerLatitude, centerLongitude, ...reading }) => {
      const level = storedLevel(reading.level);
      return {
        ...reading,
        level,
        spacing: storedSpacing(spacingMeters),
        custom: pinsJson !== null,
        metrics: gridMetrics(storedRanks(pointsJson), LEVEL_DEPTH[level]),
        gridCenter: storedGridCenter({ centerLatitude, centerLongitude }),
      };
    }),
  };
}

const CITY_COUNTRY = "BR";

export const PLAIN_SHAPE: Prisma.GridReadingWhereInput = { pinsJson: null, OR: [{ spacingMeters: null }, { spacingMeters: DEFAULT_SPACING }] };

async function latestReadingCenter(accountId: string, profileId: string) {
  return db.gridReading.findFirst({
    where: { accountId, profileId, source: "real", latitude: { not: null }, longitude: { not: null } },
    orderBy: { readAt: "desc" },
    select: { latitude: true, longitude: true, placeId: true, cid: true },
  });
}

export async function saveProfilePosition(profileId: string, position: ProfilePosition): Promise<void> {
  const data = { latitude: position.latitude, longitude: position.longitude, positionSource: position.source };
  const approximateOnly = position.source === "exact" ? {} : { OR: [{ positionSource: null }, { positionSource: { not: "exact" } }] };
  await db.googleProfile.updateMany({ where: { id: profileId, ...approximateOnly }, data });
}

const centerDeps: CenterDeps = {
  async readingCenter(accountId, profileId) {
    const reading = await latestReadingCenter(accountId, profileId);
    return reading && reading.latitude !== null && reading.longitude !== null ? { latitude: reading.latitude, longitude: reading.longitude } : null;
  },
  addressLookup: (address) => addressLookup(address),
  cityCenter: (city) => cityCenter(CITY_COUNTRY, city),
  save: saveProfilePosition,
};

export async function knownBusinessPosition(accountId: string, profileId: string): Promise<Center | null> {
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { latitude: true, longitude: true, positionSource: true } });
  const stored = profile ? storedPosition(profile) : null;
  if (stored) return { latitude: stored.latitude, longitude: stored.longitude };
  return centerDeps.readingCenter(accountId, profileId);
}

export type PreviewPlace = { position: ProfilePosition | null; address: string | null; city: string | null };

export async function previewPlace(accountId: string, profileId: string): Promise<PreviewPlace> {
  const profile = await db.googleProfile.findFirst({
    where: { id: profileId, accountId, active: true },
    select: { id: true, accountId: true, address: true, city: true, latitude: true, longitude: true, positionSource: true },
  });
  if (!profile) return { position: null, address: null, city: null };
  return { position: await profileCenter(profile, centerDeps), address: profile.address, city: profile.city };
}

export function storeDeps(accountId: string, trackingId: string | null = null): DepsGrade {
  return {
    agora: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    chamar: (request) => callDataForSeoLogged(accountId, request, 5_400),
    queue: (tasks, level) => runPointsQueue(accountId, tasks, level),
    async same(account, reference) {
      return db.gridReading.findUnique({ where: { accountId_reference: { accountId: account, reference } }, select: { id: true } });
    },
    async storedCenter(account, profileId) {
      const l = await latestReadingCenter(account, profileId);
      return l && l.latitude !== null && l.longitude !== null ? { latitude: l.latitude, longitude: l.longitude, placeId: l.placeId, cid: l.cid } : null;
    },
    async debitar(account, points, reference, level) {
      const r = await spendCredits(account, LEVEL_PRICE_ITEM[level], points, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
    async refund(account, credits, reference, level) {
      if (credits <= 0) return;
      await db.$transaction(async (tx) => {
        const ja = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
        if (ja) return;
        const balanceRow = await tx.creditBalance.upsert({ where: { accountId: account }, update: LOCK_BALANCE_ROW, create: { accountId: account, balance: 0 } });
        const after = balanceRow.balance + credits;
        await tx.creditBalance.update({ where: { accountId: account }, data: { balance: after } });
        await tx.creditMovement.create({ data: { accountId: account, type: "reembolso", credits, item: LEVEL_PRICE_ITEM[level], reference, balanceAfter: after } });
      });
    },
    async gravar(l) {
      const summary = gridSummary(l.pontos, l.tamanho);
      const created = await db.gridReading.create({
        data: {
          accountId: l.accountId,
          profileId: l.perfilId,
          scheduledRunId: trackingId,
          reference: l.reference,
          keyword: l.palavra,
          size: l.tamanho,
          level: l.level,
          source: "real",
          latitude: l.center.latitude,
          longitude: l.center.longitude,
          placeId: l.center.placeId,
          cid: l.center.cid,
          pointsJson: JSON.stringify(l.pontos),
          pinsJson: l.pins ? JSON.stringify(l.pins) : null,
          spacingMeters: l.spacing,
          centerLatitude: l.gridCenter?.latitude ?? null,
          centerLongitude: l.gridCenter?.longitude ?? null,
          competitorsJson: JSON.stringify(l.concorrentes),
          average: summary.media,
          nearAverage: summary.nearbyAverage,
          inTop3: summary.noTopo3,
          inTop20: summary.noTopo20,
          total: summary.total,
          credits: l.creditos,
          costMicroUsd: l.costMicroUsd,
          readAt: l.lidaEm,
        },
        select: { id: true },
      });
      await keepExactCenter(l.perfilId, l.center, { save: saveProfilePosition });
      return created;
    },
  };
}

const PROFILE = { id: true, name: true, city: true, placeId: true, cid: true } as const;

export async function runProfileGrid(
  accountId: string,
  profileId: string,
  request: { palavra: string; tamanho: number; chave: string; idioma: string; level?: unknown; pins?: unknown; spacingKm?: unknown; center?: unknown; trackingId: string | null },
): Promise<GridResult | { ok: false; codigo: "sem_perfil" }> {
  const profile = await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: PROFILE });
  if (!profile) return { ok: false, codigo: "sem_perfil" };
  const { trackingId, ...resto } = request;
  return runGrid({ accountId, alvo: profile, ...resto }, storeDeps(accountId, trackingId));
}

export async function runAccountGrid(
  accountId: string,
  request: { palavra: string; tamanho: number; chave: string; idioma: string; level?: unknown; pins?: unknown; spacingKm?: unknown; center?: unknown },
): Promise<GridResult | { ok: false; codigo: "sem_perfil" }> {
  const profile = await db.googleProfile.findFirst({
    where: { accountId, active: true },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: PROFILE,
  });
  if (!profile) return { ok: false, codigo: "sem_perfil" };
  return runGrid({ accountId, alvo: profile, ...request }, storeDeps(accountId));
}
