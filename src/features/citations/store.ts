import "server-only";

import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { db } from "@/platform/db/db";
import { spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";
import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";

import { urlDirectory } from "./directories";
import { SEARCH_COST_MICRO_USD, htmlText, verifyNow, type CheckDeps, type NapBase, type CitationsActionResult, type CheckOutcome } from "./check";

type CheckView = { feitaEm: Date; result: CheckOutcome };

export type CitationsState = {
  perfil: { id: string; nome: string; cidade: string | null } | null;
  perfis: Array<{ id: string; nome: string; cidade: string | null }>;
  nap: NapBase | null;
  saldo: number;
  checks: CheckView[];
};

function readResult(json: string): CheckOutcome | null {
  try {
    const r = JSON.parse(json) as CheckOutcome;
    return r && Array.isArray(r.citations) && Array.isArray(r.missing) ? r : null;
  } catch {
    return null;
  }
}

export async function readCitationsState(accountId: string, profileId?: string): Promise<CitationsState> {
  const [all, balance] = await Promise.all([
    db.googleProfile.findMany({
      where: { accountId, active: true },
      orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
      select: { id: true, name: true, city: true, address: true, phone: true },
    }),
    db.creditBalance.findUnique({ where: { accountId } }),
  ]);
  const profiles = all.map((p) => ({ id: p.id, nome: p.name, cidade: p.city }));
  const row = profileId ? all.find((p) => p.id === profileId) : all[0];
  if (!row) return { perfil: null, perfis: profiles, nap: null, saldo: balance?.balance ?? 0, checks: [] };
  const rows = await db.citationCheck.findMany({ where: { accountId, profileId: row.id }, orderBy: { doneAt: "desc" }, take: 12 });
  const checks = rows.flatMap((l) => {
    const result = readResult(l.resultJson);
    return result ? [{ feitaEm: l.doneAt, result }] : [];
  });
  return {
    perfil: { id: row.id, nome: row.name, cidade: row.city },
    perfis: profiles,
    nap: { name: row.name, address: row.address, phone: row.phone, city: row.city },
    saldo: balance?.balance ?? 0,
    checks,
  };
}

const PAGE_LIMIT = 600_000;

async function fetchPage(url: string): Promise<string | null> {
  if (!url.startsWith("https://") || !urlDirectory(url)) return null;
  try {
    const r = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(6_000),
      headers: { "User-Agent": "Mozilla/5.0 (compatible; OpenMapSEO-citations/1.0)", Accept: "text/html" },
    });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("text/html")) return null;
    const body = await r.text();
    return htmlText(body.slice(0, PAGE_LIMIT)).slice(0, 60_000);
  } catch {
    return null;
  }
}

function storeDeps(accountId: string): CheckDeps {
  return {
    agora: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    search: (request) => callDataForSeoLogged(accountId, request, SEARCH_COST_MICRO_USD),
    pagina: fetchPage,
    async recente(account, profileId, reference, since) {
      const same = await db.citationCheck.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
      if (same) return { consistencia: same.consistency };
      const latest = await db.citationCheck.findFirst({ where: { accountId: account, profileId, doneAt: { gte: since } }, orderBy: { doneAt: "desc" } });
      return latest ? { consistencia: latest.consistency } : null;
    },
    async debitar(account, reference) {
      const r = await spendCredits(account, "citacoes", 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
    async refund(account, credits, reference) {
      if (credits <= 0) return;
      await db.$transaction(async (tx) => {
        const ja = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
        if (ja) return;
        const balanceRow = await tx.creditBalance.upsert({ where: { accountId: account }, update: LOCK_BALANCE_ROW, create: { accountId: account, balance: 0 } });
        const after = balanceRow.balance + credits;
        await tx.creditBalance.update({ where: { accountId: account }, data: { balance: after } });
        await tx.creditMovement.create({ data: { accountId: account, type: "reembolso", credits, item: "citacoes", reference, balanceAfter: after } });
      });
    },
    async gravar(v) {
      await db.citationCheck.create({
        data: {
          accountId: v.accountId,
          profileId: v.perfilId,
          reference: v.reference,
          found: v.result.citations.length,
          mismatched: v.result.citations.filter((c) => c.state === "divergente").length,
          consistency: v.result.consistency,
          resultJson: JSON.stringify(v.result),
          credits: v.creditos,
          costMicroUsd: v.costMicroUsd,
          doneAt: v.feitaEm,
        },
      });
    },
  };
}

export async function verifyAccountCitations(accountId: string, key: string, profileId?: string): Promise<CitationsActionResult | { ok: false; codigo: "sem_perfil" }> {
  const state = await readCitationsState(accountId, profileId);
  if (!state.perfil || !state.nap) return { ok: false, codigo: "sem_perfil" };
  return verifyNow({ accountId, perfilId: state.perfil.id, nap: state.nap, chave: key }, storeDeps(accountId));
}
