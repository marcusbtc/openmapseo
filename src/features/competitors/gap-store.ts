import "server-only";

import { callDataForSeo } from "@/platform/dataforseo/client";
import { createOnce } from "@/platform/db/create-once";
import { db } from "@/platform/db/db";
import { microUsd } from "@/platform/money";
import { readBalance } from "@/features/gbp/balance";
import { askThenPay, refundCharge, spendCredits } from "@/features/gbp/charges";
import { quote } from "@/features/gbp/prices";
import { dataForSeoCredentials } from "@/features/engines/store";
import { taskResult } from "@/features/keywords/dataforseo";

import { readCompetitorsState } from "./store";
import { GAP_ENDPOINT, competitorsWithSite, siteDomain, defaultLanguage, readGapJson, readGapResult, localLabs, gapRequest, type CompetitorWithSite, type GapReading } from "./gap";
import { gapReference, searchGap, type GapDeps, type GapResult } from "./gap-flow";

function configuration() {
  const country = (process.env.DATAFORSEO_KEYWORDS_COUNTRY?.trim() || "BR").toUpperCase();
  return { country, language: (process.env.DATAFORSEO_KEYWORDS_LANGUAGE?.trim() || defaultLanguage(country)).toLowerCase() };
}

export type GapState = {
  available: boolean;
  price: number;
  yourDomain: string | null;
  options: CompetitorWithSite[];
  last: { readAt: Date; reading: GapReading } | null;
};

export async function readGapState(accountId: string, profileId: string, site: string | null, competitors: Parameters<typeof competitorsWithSite>[0] | null): Promise<GapState> {
  const ownDomain = siteDomain(site);
  const rows = await db.keywordGapReading.findMany({
    where: { accountId, profileId },
    orderBy: { readAt: "desc" },
    take: 3,
    select: { readAt: true, dataJson: true },
  });
  let latest: GapState["last"] = null;
  for (const l of rows) {
    const reading = readGapJson(l.dataJson);
    if (reading && reading.yourDomain === ownDomain) {
      latest = { readAt: l.readAt, reading };
      break;
    }
  }
  return {
    available: Boolean(dataForSeoCredentials()) && localLabs(configuration().country) !== null,
    price: quote("lacunaPalavras"),
    yourDomain: ownDomain,
    options: competitors ? competitorsWithSite(competitors, ownDomain) : [],
    last: latest,
  };
}

function depsOf(accountId: string): GapDeps {
  const cfg = configuration();
  return {
    price: quote("lacunaPalavras"),
    country: cfg.country,
    balance: readBalance,
    async saved(account, reference) {
      const l = await db.keywordGapReading.findUnique({ where: { accountId_reference: { accountId: account, reference } }, select: { dataJson: true } });
      return l ? readGapJson(l.dataJson) : null;
    },
    async search(competitor, you) {
      const cred = dataForSeoCredentials();
      const local = localLabs(cfg.country);
      if (!cred || local === null) return null;
      const r = await callDataForSeo(
        { endpoint: GAP_ENDPOINT, body: gapRequest({ competitor, you, local, language: cfg.language }), quotedCostMicroUsd: microUsd(0) },
        { fetch, access: cred },
      );
      await db.providerCall.create({
        data: {
          accountId,
          provider: "dataforseo",
          endpoint: GAP_ENDPOINT,
          costMicroUsd: r.registro.costMicroUsd,
          durationMs: r.registro.durationMs,
          httpStatus: r.registro.statusHttp,
          taskId: r.registro.taskId,
          error: r.registro.error,
        },
      });
      return readGapResult(taskResult({ ok: r.registro.ok, corpo: r.body, erro: r.registro.error }));
    },
    async debit(account, reference) {
      const r = await spendCredits(account, "lacunaPalavras", 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
    refund: (account, credits, reference) => refundCharge(account, "lacunaPalavras", credits, reference),
    save: (l) =>
      createOnce(() =>
        db.keywordGapReading.create({
          data: {
            accountId: l.accountId,
            profileId: l.profileId,
            reference: l.reference,
            competitorDomain: l.reading.competitorDomain,
            dataJson: JSON.stringify(l.reading),
            credits: l.credits,
          },
        }),
      ),
  };
}

export async function searchAccountGap(accountId: string, placeId: string, key: string, profileId: string | null): Promise<GapResult> {
  const state = await readCompetitorsState(accountId, profileId);
  const deps = depsOf(accountId);
  const request = { accountId, target: state.target ? { id: state.target.id, site: state.target.site } : null, competitors: state.latest?.reading ?? null, placeId, key };
  return askThenPay(accountId, "lacunaPalavras", gapReference(key), () => searchGap(request, deps), (balance) => ({ ok: false, codigo: "saldo", saldo: balance, preco: deps.price }));
}
