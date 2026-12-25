import "server-only";

import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { db } from "@/platform/db/db";
import { dataForSeoCredentials } from "@/features/engines/store";

import { engineQuotedMicro, ehMotorIa, isAiCountry, parseReading, type VerifiedRow, type AiCountry } from "./read";
import { verify, type StoredRow, type VerifyDeps, type VerifyResult } from "./check";
import { knownBusinesses } from "./known-store";
import { debitAiCredits, refundAiCredits } from "./credit-store";

type AiOverviewProfile = { id: string; name: string; city: string | null; site: string | null; category: string | null };

export type Run = { run: string; feitaEm: Date; verificadas: number; answered: number; citado: number };

export type AiOverviewState = {
  profile: AiOverviewProfile | null;
  balance: number;
  linhas: VerifiedRow[];
  runs: Run[];
  ultimas: { buscas: string[]; motores: string[]; country: AiCountry | null };
  configured: boolean;
};

const MAX_ROWS = 400;

export async function readAiOverviewState(accountId: string, profileId: string | null): Promise<AiOverviewState> {
  const [profile, balance] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: { id: true, name: true, city: true, site: true, category: true } }) : null,
    db.creditBalance.findUnique({ where: { accountId } }),
  ]);
  const configured = dataForSeoCredentials() !== null;
  const empty = { profile, balance: balance?.balance ?? 0, linhas: [], runs: [], ultimas: { buscas: [], motores: [], country: null }, configured };
  if (!profile) return empty;

  const rawItems = await db.aiOverviewCheck.findMany({ where: { accountId, profileId: profile.id }, orderBy: { doneAt: "desc" }, take: MAX_ROWS });
  if (!rawItems.length) return empty;

  const latestOf = new Map<string, VerifiedRow>();
  const perRun = new Map<string, Run>();
  for (const b of rawItems) {
    if (!ehMotorIa(b.engine)) continue;
    const r = perRun.get(b.round) ?? { run: b.round, feitaEm: b.doneAt, verificadas: 0, answered: 0, citado: 0 };
    if (b.status === "ok") {
      r.verificadas += 1;
      if (b.hasAnswer) r.answered += 1;
      if (b.cited) r.citado += 1;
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
    latestOf.set(key, { busca: b.query, motor: b.engine, ok: true, feitaEm: b.doneAt, leitura: reading });
  }

  const latest = rawItems[0];
  const fromLatest = rawItems.filter((b) => b.round === latest.round);
  return {
    profile,
    balance: balance?.balance ?? 0,
    linhas: [...latestOf.values()],
    runs: [...perRun.values()].filter((r) => r.verificadas > 0).slice(0, 12).reverse(),
    ultimas: {
      buscas: [...new Set(fromLatest.map((b) => b.query))],
      motores: [...new Set(fromLatest.map((b) => b.engine))],
      country: isAiCountry(latest.country) ? latest.country : null,
    },
    configured,
  };
}

function storeDeps(accountId: string): VerifyDeps {
  return {
    agora: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    chamar: (request, motor) => callDataForSeoLogged(accountId, request, engineQuotedMicro(motor)),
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
            profileId: l.perfilId,
            round: l.run,
            query: l.busca,
            engine: l.motor,
            country: l.pais,
            status: l.ok ? "ok" : "falhou",
            hasAnswer: l.leitura?.hasAnswer ?? false,
            cited: l.leitura?.cited ?? false,
            sourceSite: l.leitura?.siteIsSource ?? false,
            resultJson: l.leitura ? JSON.stringify(l.leitura) : null,
            error: l.erro,
            credits: l.creditos,
            costMicroUsd: l.costMicroUsd,
            doneAt: l.feitaEm,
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
