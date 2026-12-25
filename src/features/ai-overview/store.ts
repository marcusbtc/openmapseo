import "server-only";

import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { db } from "@/platform/db/db";
import { dataForSeoCredentials } from "@/features/engines/store";
import { readBalance } from "@/features/gbp/balance";

import { engineQuotedMicro, isAiEngine, isAiCountry, parseReading, type VerifiedRow, type AiCountry } from "./read";
import { verify, type StoredRow, type VerifyDeps, type VerifyResult } from "./check";
import { knownBusinesses } from "./known-store";
import { debitAiCredits, refundAiCredits } from "./credit-store";

type AiOverviewProfile = { id: string; name: string; city: string | null; site: string | null; category: string | null };

export type Run = { run: string; checkedAt: Date; checked: number; answered: number; cited: number };

export type AiOverviewState = {
  profile: AiOverviewProfile | null;
  balance: number;
  rows: VerifiedRow[];
  runs: Run[];
  latest: { searches: string[]; engines: string[]; country: AiCountry | null };
  configured: boolean;
};

const MAX_ROWS = 400;

export async function readAiOverviewState(accountId: string, profileId: string | null): Promise<AiOverviewState> {
  const [profile, balance] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: { id: true, name: true, city: true, site: true, category: true } }) : null,
    readBalance(accountId),
  ]);
  const configured = dataForSeoCredentials() !== null;
  const empty = { profile, balance, rows: [], runs: [], latest: { searches: [], engines: [], country: null }, configured };
  if (!profile) return empty;

  const rawItems = await db.aiOverviewCheck.findMany({ where: { accountId, profileId: profile.id }, orderBy: { doneAt: "desc" }, take: MAX_ROWS });
  if (!rawItems.length) return empty;

  const latestOf = new Map<string, VerifiedRow>();
  const perRun = new Map<string, Run>();
  for (const b of rawItems) {
    if (!isAiEngine(b.engine)) continue;
    const r = perRun.get(b.round) ?? { run: b.round, checkedAt: b.doneAt, checked: 0, answered: 0, cited: 0 };
    if (b.status === "ok") {
      r.checked += 1;
      if (b.hasAnswer) r.answered += 1;
      if (b.cited) r.cited += 1;
    }
    perRun.set(b.round, r);
    if (b.status !== "ok") continue;
    const key = `${b.engine}|${b.query.toLowerCase()}`;
    const newer = latestOf.get(key);
    if (newer) {
      newer.citedBefore ??= b.cited;
      continue;
    }
    let raw: unknown = null;
    try {
      raw = b.resultJson ? JSON.parse(b.resultJson) : null;
    } catch {
      raw = null;
    }
    const reading = parseReading(raw);
    if (!reading) continue;
    latestOf.set(key, { search: b.query, engine: b.engine, ok: true, checkedAt: b.doneAt, reading: reading });
  }

  const latest = rawItems[0];
  const fromLatest = rawItems.filter((b) => b.round === latest.round);
  return {
    profile,
    balance,
    rows: [...latestOf.values()],
    runs: [...perRun.values()].filter((r) => r.checked > 0).slice(0, 12).reverse(),
    latest: {
      searches: [...new Set(fromLatest.map((b) => b.query))],
      engines: [...new Set(fromLatest.map((b) => b.engine))],
      country: isAiCountry(latest.country) ? latest.country : null,
    },
    configured,
  };
}

function storeDeps(accountId: string): VerifyDeps {
  return {
    agora: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    chamar: (request, engine) => callDataForSeoLogged(accountId, request, engineQuotedMicro(engine)),
    known: knownBusinesses,
    async alreadyRan(account, run) {
      return db.aiOverviewCheck.count({ where: { accountId: account, round: run } });
    },
    debitar: debitAiCredits,
    refund: refundAiCredits,
    async gravar(rows) {
      const create = (l: StoredRow) =>
        db.aiOverviewCheck.create({
          data: {
            accountId: l.accountId,
            profileId: l.profileId,
            round: l.run,
            query: l.search,
            engine: l.engine,
            country: l.country,
            status: l.ok ? "ok" : "falhou",
            hasAnswer: l.reading?.hasAnswer ?? false,
            cited: l.reading?.cited ?? false,
            sourceSite: l.reading?.siteIsSource ?? false,
            resultJson: l.reading ? JSON.stringify(l.reading) : null,
            error: l.error,
            credits: l.credits,
            costMicroUsd: l.costMicroUsd,
            doneAt: l.checkedAt,
          },
        });
      try {
        await db.$transaction(rows.map(create));
      } catch (error) {
        const stored = await db.aiOverviewCheck.findMany({ where: { accountId, round: rows[0]?.run }, select: { status: true } });
        if (!stored.length || stored.some(({ status }) => status !== "ok")) throw error;
      }
    },
  };
}

export async function verifyAccount(
  accountId: string,
  request: { buscas: readonly unknown[]; motores: readonly unknown[]; pais: unknown; chave: string; confirmedCost: number },
  profileId: string | null,
): Promise<VerifyResult | { ok: false; codigo: "sem_perfil" }> {
  const profile = profileId ? await db.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: { id: true, name: true, site: true, city: true } }) : null;
  if (!profile) return { ok: false, codigo: "sem_perfil" };
  if (!isAiCountry(request.pais)) return { ok: false, codigo: "invalido" };
  return verify(
    { accountId, perfil: profile, buscas: request.buscas, motores: request.motores, pais: request.pais, chave: request.chave, confirmedCost: request.confirmedCost },
    storeDeps(accountId),
  );
}
