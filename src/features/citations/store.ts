import "server-only";

import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { createOnce } from "@/platform/db/create-once";
import { db } from "@/platform/db/db";
import { readBalance } from "@/features/gbp/balance";
import { refundCharge, spendCredits } from "@/features/gbp/charges";
import { dataForSeoCredentials } from "@/features/engines/store";

import { SEARCH_COST_MICRO_USD, verifyNow, type CheckDeps, type NapBase, type CitationsActionResult, type CheckOutcome } from "./check";
import { readListingPage } from "./listing-page";

type CheckView = { checkedAt: Date; result: CheckOutcome };

export type CitationsState = {
  profile: { id: string; name: string; city: string | null } | null;
  nap: NapBase | null;
  balance: number;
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

export async function readCitationsState(accountId: string, profileId: string | null): Promise<CitationsState> {
  const [row, balance] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: { id: true, name: true, city: true, address: true, phone: true } }) : null,
    readBalance(accountId),
  ]);
  if (!row) return { profile: null, nap: null, balance: balance, checks: [] };
  const rows = await db.citationCheck.findMany({ where: { accountId, profileId: row.id }, orderBy: { doneAt: "desc" }, take: 12 });
  const checks = rows.flatMap((l) => {
    const result = readResult(l.resultJson);
    return result ? [{ checkedAt: l.doneAt, result }] : [];
  });
  return {
    profile: { id: row.id, name: row.name, city: row.city },
    nap: { name: row.name, address: row.address, phone: row.phone, city: row.city },
    balance: balance,
    checks,
  };
}

function storeDeps(accountId: string): CheckDeps {
  return {
    agora: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    search: (request) => callDataForSeoLogged(accountId, request, SEARCH_COST_MICRO_USD),
    pagina: readListingPage,
    async recente(account, profileId, reference, since) {
      const same = await db.citationCheck.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
      if (same) return { consistency: same.consistency };
      const latest = await db.citationCheck.findFirst({ where: { accountId: account, profileId, doneAt: { gte: since } }, orderBy: { doneAt: "desc" } });
      return latest ? { consistency: latest.consistency } : null;
    },
    async debitar(account, reference) {
      const r = await spendCredits(account, "citacoes", 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
    refund: (account, credits, reference) => refundCharge(account, "citacoes", credits, reference),
    gravar: (v) =>
      createOnce(() =>
        db.citationCheck.create({
          data: {
            accountId: v.accountId,
            profileId: v.profileId,
            reference: v.reference,
            found: v.result.citations.length,
            mismatched: v.result.citations.filter((c) => c.state === "divergente").length,
            consistency: v.result.consistency,
            resultJson: JSON.stringify(v.result),
            credits: v.credits,
            costMicroUsd: v.costMicroUsd,
            doneAt: v.checkedAt,
          },
        }),
      ),
  };
}

export async function verifyAccountCitations(accountId: string, key: string, profileId: string | null): Promise<CitationsActionResult | { ok: false; codigo: "sem_perfil" }> {
  const state = await readCitationsState(accountId, profileId);
  if (!state.profile || !state.nap) return { ok: false, codigo: "sem_perfil" };
  return verifyNow({ accountId, perfilId: state.profile.id, nap: state.nap, chave: key }, storeDeps(accountId));
}
