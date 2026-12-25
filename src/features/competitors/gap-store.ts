import "server-only";

import { callDataForSeo } from "@/platform/dataforseo/client";
import { createOnce } from "@/platform/db/create-once";
import { db } from "@/platform/db/db";
import { microUsd } from "@/features/gbp/money";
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
  return { pais: country, idioma: (process.env.DATAFORSEO_KEYWORDS_LANGUAGE?.trim() || defaultLanguage(country)).toLowerCase() };
}

export type GapState = {
  available: boolean;
  preco: number;
  dominioVoce: string | null;
  options: CompetitorWithSite[];
  ultima: { lidaEm: Date; leitura: GapReading } | null;
};

export async function readGapState(accountId: string, profileId: string, site: string | null, competitors: Parameters<typeof competitorsWithSite>[0] | null): Promise<GapState> {
  const ownDomain = siteDomain(site);
  const rows = await db.keywordGapReading.findMany({
    where: { accountId, profileId },
    orderBy: { readAt: "desc" },
    take: 3,
    select: { readAt: true, dataJson: true },
  });
  let latest: GapState["ultima"] = null;
  for (const l of rows) {
    const reading = readGapJson(l.dataJson);
    if (reading && reading.yourDomain === ownDomain) {
      latest = { lidaEm: l.readAt, leitura: reading };
      break;
    }
  }
  return {
    available: Boolean(dataForSeoCredentials()) && localLabs(configuration().pais) !== null,
    preco: quote("lacunaPalavras"),
    dominioVoce: ownDomain,
    options: competitors ? competitorsWithSite(competitors, ownDomain) : [],
    ultima: latest,
  };
}

function depsDa(accountId: string): GapDeps {
  const cfg = configuration();
  return {
    preco: quote("lacunaPalavras"),
    pais: cfg.pais,
    saldo: readBalance,
    async saved(account, reference) {
      const l = await db.keywordGapReading.findUnique({ where: { accountId_reference: { accountId: account, reference } }, select: { dataJson: true } });
      return l ? readGapJson(l.dataJson) : null;
    },
    async search(competitor, you) {
      const cred = dataForSeoCredentials();
      const local = localLabs(cfg.pais);
      if (!cred || local === null) return null;
      const r = await callDataForSeo(
        { endpoint: GAP_ENDPOINT, body: gapRequest({ concorrente: competitor, voce: you, local, idioma: cfg.idioma }), quotedCostMicroUsd: microUsd(0) },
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
    async debitar(account, reference) {
      const r = await spendCredits(account, "lacunaPalavras", 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
    refund: (account, credits, reference) => refundCharge(account, "lacunaPalavras", credits, reference),
    gravar: (l) =>
      createOnce(() =>
        db.keywordGapReading.create({
          data: {
            accountId: l.accountId,
            profileId: l.perfilId,
            reference: l.reference,
            competitorDomain: l.leitura.competitorDomain,
            dataJson: JSON.stringify(l.leitura),
            credits: l.creditos,
          },
        }),
      ),
  };
}

export async function searchAccountGap(accountId: string, placeId: string, key: string, profileId: string | null): Promise<GapResult> {
  const state = await readCompetitorsState(accountId, profileId);
  const deps = depsDa(accountId);
  const request = { accountId, alvo: state.alvo ? { id: state.alvo.id, site: state.alvo.site } : null, concorrentes: state.ultima?.leitura ?? null, placeId, chave: key };
  return askThenPay(accountId, "lacunaPalavras", gapReference(key), () => searchGap(request, deps), (saldo) => ({ ok: false, codigo: "saldo", saldo, preco: deps.preco }));
}
