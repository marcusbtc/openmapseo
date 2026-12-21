import "server-only";

import { saveKeywordCampaign } from "@/features/campaigns/store";
import { db } from "@/platform/db/db";
import { gridMetrics } from "@/features/grid/metrics";
import { gridSize, LEVEL_DEPTH, storedLevel } from "@/features/grid/model";
import { readingShapeKey, storedRanks } from "@/features/grid/store";
import { readProfileById } from "@/features/health/store";

import {
  isFrequency,
  isKind,
  runDue,
  type Scheduled,
  type DepsAgenda,
  type FrequencyChoice,
  type Frequency,
  type GridHistoryPoint,
  type RunResult,
  type RunSummary,
  type TrackingKind,
} from "./model";

const HEALTH_READS_PER_CALL = 20;
const HEALTH_READS_AT_ONCE = 3;

const TRANSIENT = new Set(["saldo", "api", "sem_acesso", "erro"]);

export type PrimaryProfile = { id: string; name: string };

export async function primaryProfile(accountId: string): Promise<PrimaryProfile | null> {
  return db.googleProfile.findFirst({
    where: { accountId, active: true },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { id: true, name: true },
  });
}

export type TrackingView = {
  id: string;
  tipo: TrackingKind;
  frequencia: Frequency;
  palavra: string;
  tamanho: number;
  active: boolean;
  proximaEm: Date;
  lastAt: Date | null;
  lastStatus: string | null;
};

function vista(l: { id: string; type: string; frequency: string; keyword: string; size: number; active: boolean; nextAt: Date; lastAt: Date | null; lastStatus: string | null }): TrackingView | null {
  if (!isKind(l.type) || !isFrequency(l.frequency)) return null;
  return { id: l.id, tipo: l.type, frequencia: l.frequency, palavra: l.keyword, tamanho: l.size, active: l.active, proximaEm: l.nextAt, lastAt: l.lastAt, lastStatus: l.lastStatus };
}

export async function listTrackings(accountId: string, profileId: string, kind: TrackingKind): Promise<TrackingView[]> {
  const rows = await db.scheduledRun.findMany({ where: { accountId, profileId, type: kind }, orderBy: [{ active: "desc" }, { keyword: "asc" }] });
  return rows.flatMap((l) => vista(l) ?? []);
}

export type kind = { type: TrackingKind; choice: FrequencyChoice; palavra: string; tamanho: number };

export async function saveTracking(accountId: string, request: kind, now = new Date(), profileId?: string): Promise<{ ok: true } | { ok: false; codigo: "sem_perfil" | "invalida" }> {
  const profile = profileId ? await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { id: true, name: true } }) : await primaryProfile(accountId);
  if (!profile) return { ok: false, codigo: "sem_perfil" };
  const keyword = request.type === "saude" ? "" : request.palavra;
  const size = request.type === "saude" ? 0 : (gridSize(request.tamanho) ?? 0);
  if (request.type === "grade" && (!keyword || (!size && request.choice !== "desligado"))) return { ok: false, codigo: "invalida" };
  if (request.type === "grade") {
    await saveKeywordCampaign(accountId, profile.id, keyword, size, request.choice === "desligado" ? "off" : request.choice === "semanal" ? "weekly" : "monthly", now);
    return { ok: true };
  }
  const key = { accountId_profileId_type_keyword: { accountId, profileId: profile.id, type: request.type, keyword } };

  if (request.choice === "desligado") {
    await db.scheduledRun.updateMany({ where: { accountId, profileId: profile.id, type: request.type, keyword }, data: { active: false } });
    return { ok: true };
  }
  const current = await db.scheduledRun.findUnique({ where: key });
  const reconnect = !current || !current.active;
  await db.scheduledRun.upsert({
    where: key,
    create: { accountId, profileId: profile.id, type: request.type, keyword, size, frequency: request.choice, active: true, nextAt: now },
    update: { frequency: request.choice, size, active: true, ...(reconnect ? { nextAt: now } : {}) },
  });
  return { ok: true };
}

export async function gridHistory(accountId: string, profileId: string, keyword: string): Promise<GridHistoryPoint[]> {
  const rows = await db.gridReading.findMany({
    where: { accountId, profileId, keyword, source: "real" },
    orderBy: { readAt: "desc" },
    take: 52,
    select: { readAt: true, source: true, size: true, level: true, pinsJson: true, pointsJson: true, spacingMeters: true, average: true, nearAverage: true, inTop3: true, inTop20: true, total: true },
  });
  return rows.reverse().map(({ pinsJson, spacingMeters, pointsJson, level, ...row }) => ({
    ...row,
    shape: readingShapeKey({ size: row.size, pinsJson, spacingMeters }),
    metrics: gridMetrics(storedRanks(pointsJson), LEVEL_DEPTH[storedLevel(level)]),
  }));
}

async function runHealth(item: Scheduled, key: string): Promise<RunResult> {
  const r = await readProfileById(item.accountId, item.perfilId, key);
  if (r.ok) return { ok: true };
  return { ok: false, codigo: r.codigo, retry: TRANSIENT.has(r.codigo) };
}

function storeDeps(): DepsAgenda {
  return {
    agora: () => new Date(),
    async overdue(now, limit) {
      const rows = await db.scheduledRun.findMany({ where: { type: "saude", active: true, nextAt: { lte: now } }, orderBy: { nextAt: "asc" }, take: limit });
      return rows.flatMap((l): Scheduled[] =>
        isKind(l.type) && isFrequency(l.frequency)
          ? [{ id: l.id, accountId: l.accountId, perfilId: l.profileId, tipo: l.type, frequencia: l.frequency, palavra: l.keyword, tamanho: l.size, proximaEm: l.nextAt }]
          : [],
      );
    },
    async reservar(id, de, para) {
      const r = await db.scheduledRun.updateMany({ where: { id, active: true, nextAt: de }, data: { nextAt: para } });
      return r.count === 1;
    },
    async run(item, key) {
      const profile = await db.googleProfile.findFirst({ where: { id: item.perfilId, accountId: item.accountId, active: true }, select: { id: true } });
      if (!profile) return { ok: false, codigo: "sem_perfil", retry: false };
      return runHealth(item, key);
    },
    async registrar(id, entry) {
      await db.scheduledRun.update({ where: { id }, data: { lastAt: entry.em, lastStatus: entry.status, ...(entry.proximaEm ? { nextAt: entry.proximaEm } : {}) } });
    },
  };
}

export async function runTrackings(): Promise<RunSummary> {
  return runDue(storeDeps(), HEALTH_READS_PER_CALL, HEALTH_READS_AT_ONCE);
}
