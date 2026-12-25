import "server-only";

import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { createOnce } from "@/platform/db/create-once";
import { db } from "@/platform/db/db";
import { refundCharge, spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";

import { readNow, type ReadingTarget, type ReadingDeps, type ReadingResult } from "./reading";
import { parseProfile, type PublicProfile } from "./health";

type AccountProfile = ReadingTarget & { favorite: boolean };

type ReadingView = { readAt: Date; nota: number; profile: PublicProfile | null };

export type HealthState = {
  profile: AccountProfile | null;
  balance: number;
  readings: ReadingView[];
};

export async function readHealthState(accountId: string, profileId: string | null): Promise<HealthState> {
  const [profileRow, balance] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { id: true, name: true, city: true, placeId: true, cid: true, favorite: true } }) : null,
    db.creditBalance.findUnique({ where: { accountId } }),
  ]);
  if (!profileRow) return { profile: null, balance: balance?.balance ?? 0, readings: [] };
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
    refund: (account, credits, reference) => refundCharge(account, "saude", credits, reference),
    save: (l) =>
      createOnce(() =>
        db.healthReading.create({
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
        }),
      ),
  };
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
