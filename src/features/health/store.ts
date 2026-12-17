import "server-only";

import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { db } from "@/platform/db/db";
import { spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";
import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";

import { readNow, type ReadingTarget, type ReadingDeps, type ReadingResult } from "./reading";
import { parseProfile, type PublicProfile } from "./health";

type AccountProfile = ReadingTarget & { favorite: boolean };

type ReadingView = { readAt: Date; nota: number; profile: PublicProfile | null };

export type HealthState = {
  profile: AccountProfile | null;
  perfis: Array<{ id: string; nome: string; cidade: string | null }>;
  balance: number;
  readings: ReadingView[];
};

export async function readHealthState(accountId: string, profileId?: string): Promise<HealthState> {
  const [all, balance] = await Promise.all([
    db.googleProfile.findMany({ where: { accountId, active: true }, orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }], select: { id: true, name: true, city: true, placeId: true, cid: true, favorite: true } }),
    db.creditBalance.findUnique({ where: { accountId } }),
  ]);
  const profileRow = profileId ? all.find((p) => p.id === profileId) : all[0];
  const profiles = all.map((p) => ({ id: p.id, nome: p.name, cidade: p.city }));
  if (!profileRow) return { profile: null, perfis: profiles, balance: balance?.balance ?? 0, readings: [] };
  const rows = await db.healthReading.findMany({ where: { accountId, profileId: profileRow.id }, orderBy: { readAt: "asc" } });
  const readings = rows.map((l): ReadingView => {
    let raw: unknown = null;
    try {
      raw = JSON.parse(l.profileJson);
    } catch {
      raw = null;
    }
    const stored = parseProfile(raw);
    return { readAt: l.readAt, nota: l.score, profile: stored.ok ? stored.profile : null };
  });
  return {
    profile: { id: profileRow.id, name: profileRow.name, city: profileRow.city, placeId: profileRow.placeId, cid: profileRow.cid, favorite: profileRow.favorite },
    perfis: profiles,
    balance: balance?.balance ?? 0,
    readings,
  };
}

function storeDeps(accountId: string): ReadingDeps {
  return {
    now: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    call: (requested) => callDataForSeoLogged(accountId, requested, 5_400),
    async recente(account, profileId, reference, since) {
      const same = await db.healthReading.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
      if (same) return { nota: same.score };
      const latest = await db.healthReading.findFirst({ where: { accountId: account, profileId, readAt: { gte: since } }, orderBy: { readAt: "desc" } });
      return latest ? { nota: latest.score } : null;
    },
    async debit(account, credits, reference) {
      const r = await spendCredits(account, "saude", 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, balance: r.balance };
    },
    async refund(account, credits, reference) {
      if (credits <= 0) return;
      await db.$transaction(async (tx) => {
        const existing = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
        if (existing) return;
        const balanceRow = await tx.creditBalance.upsert({ where: { accountId: account }, update: LOCK_BALANCE_ROW, create: { accountId: account, balance: 0 } });
        const after = balanceRow.balance + credits;
        await tx.creditBalance.update({ where: { accountId: account }, data: { balance: after } });
        await tx.creditMovement.create({ data: { accountId: account, type: "reembolso", credits, item: "saude", reference, balanceAfter: after } });
      });
    },
    async save(l) {
      await db.healthReading.create({
        data: {
          accountId: l.accountId,
          profileId: l.profileId,
          reference: l.reference,
          score: l.nota,
          missing: l.faltas,
          partial: l.parciais,
          profileJson: JSON.stringify(l.profile),
          credits: l.credits,
          costMicroUsd: l.costMicroUsd,
          readAt: l.readAt,
        },
      });
    },
  };
}

export async function readAccountProfile(accountId: string, key: string): Promise<ReadingResult | { ok: false; codigo: "sem_perfil" }> {
  const state = await readHealthState(accountId);
  if (!state.profile) return { ok: false, codigo: "sem_perfil" };
  return readNow({ accountId, target: state.profile, key }, storeDeps(accountId));
}

export async function readProfileById(accountId: string, profileId: string, key: string): Promise<ReadingResult | { ok: false; codigo: "sem_perfil" }> {
  const profileRow = await db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { id: true, name: true, city: true, placeId: true, cid: true } });
  if (!profileRow) return { ok: false, codigo: "sem_perfil" };
  return readNow({ accountId, target: profileRow, key }, storeDeps(accountId));
}

export async function readLatestReading(accountId: string, profileId: string): Promise<{ readAt: Date; nota: number; profile: PublicProfile; total: number } | null> {
  const total = await db.healthReading.count({ where: { accountId, profileId } });
  const rows = await db.healthReading.findMany({ where: { accountId, profileId }, orderBy: { readAt: "desc" }, take: 5 });
  for (const l of rows) {
    let raw: unknown = null;
    try {
      raw = JSON.parse(l.profileJson);
    } catch {
      raw = null;
    }
    const stored = parseProfile(raw);
    if (stored.ok) return { readAt: l.readAt, nota: l.score, profile: stored.profile, total };
  }
  return null;
}
