import "server-only";

import { businessCountry } from "@/features/citations/nap";
import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { db } from "@/platform/db/db";
import { spendCredits } from "@/features/gbp/record";
import { dataForSeoCredentials } from "@/features/engines/store";
import { siteDomain } from "@/features/reports/format";
import { LOCK_BALANCE_ROW } from "@/features/gbp/ledger";

import { analyzeDomain, type AnalysisDeps, type AnalysisResult } from "./analyze";
import { QUOTED_COST_MICRO, isDomainCountry, normalizeDomain, type BacklinksReading, type OverviewReading, type DomainCountry } from "./read";

export type AnalysisView = {
  dominio: string;
  pais: DomainCountry;
  visao: OverviewReading | null;
  backlinks: BacklinksReading | null;
  withoutSignature: boolean;
  feitaEm: Date;
};

type HistoryPoint = { feitaEm: Date; trafego: number | null; palavras: number | null; autoridade: number | null; dominios: number | null };

export type DomainState = {
  profileDomain: string | null;
  profileCountry: DomainCountry;
  saldo: number;
  configured: boolean;
  atual: AnalysisView | null;
  history: HistoryPoint[];
  recentes: Array<{ dominio: string; feitaEm: Date }>;
};

function json<T>(text: string | null): T | null {
  if (!text) return null;
  try {
    const v = JSON.parse(text) as T;
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

type Row = { domain: string; country: string; overviewJson: string | null; backlinksJson: string | null; unsubscribed: boolean; doneAt: Date };

function vista(l: Row): AnalysisView {
  return {
    dominio: l.domain,
    pais: isDomainCountry(l.country) ? l.country : "BR",
    visao: json<OverviewReading>(l.overviewJson),
    backlinks: json<BacklinksReading>(l.backlinksJson),
    withoutSignature: l.unsubscribed,
    feitaEm: l.doneAt,
  };
}

const MAX_RECENT = 12;
const MAX_HISTORY = 12;

export async function readDomainState(accountId: string, request?: string | null, profileId?: string): Promise<DomainState> {
  const [profile, balance] = await Promise.all([
    db.googleProfile.findFirst({
      where: { accountId, active: true, ...(profileId ? { id: profileId } : {}) },
      orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
      select: { id: true, site: true, phone: true, address: true },
    }),
    db.creditBalance.findUnique({ where: { accountId } }),
  ]);
  const fromClient = { accountId, profileId: profile?.id ?? null };
  const latestItems = await db.domainAnalysis.findMany({ where: fromClient, orderBy: { doneAt: "desc" }, take: 60, select: { domain: true, doneAt: true } });
  const profileDomain = normalizeDomain(siteDomain(profile?.site) ?? "");
  const profileCountry = businessCountry(profile?.phone ?? null, profile?.address ?? null);

  const seenItems = new Set<string>();
  const recentItems: DomainState["recentes"] = [];
  for (const u of latestItems) {
    if (seenItems.has(u.domain)) continue;
    seenItems.add(u.domain);
    recentItems.push({ dominio: u.domain, feitaEm: u.doneAt });
    if (recentItems.length >= MAX_RECENT) break;
  }

  const chosen = normalizeDomain(request ?? "") ?? recentItems[0]?.dominio ?? null;
  const latest = chosen ? await db.domainAnalysis.findFirst({ where: { ...fromClient, domain: chosen }, orderBy: { doneAt: "desc" }, select: { country: true } }) : null;
  const rows = latest
    ? await db.domainAnalysis.findMany({ where: { ...fromClient, domain: chosen!, country: latest.country }, orderBy: { doneAt: "desc" }, take: MAX_HISTORY })
    : [];
  const views = rows.map(vista);
  return {
    profileDomain,
    profileCountry,
    saldo: balance?.balance ?? 0,
    configured: dataForSeoCredentials() !== null,
    atual: views[0] ?? null,
    history: views.map((v) => ({
      feitaEm: v.feitaEm,
      trafego: v.visao?.organic.traffic ?? null,
      palavras: v.visao?.organic.keywords ?? null,
      autoridade: v.backlinks?.authority ?? null,
      dominios: v.backlinks?.domains ?? null,
    })),
    recentes: recentItems,
  };
}

function storeDeps(accountId: string): AnalysisDeps {
  return {
    agora: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    chamar: (request) => callDataForSeoLogged(accountId, request, QUOTED_COST_MICRO[request.parte], { ignoreLogFailure: true }),
    async alreadyStored(account, reference) {
      const ja = await db.domainAnalysis.findUnique({ where: { accountId_reference: { accountId: account, reference } }, select: { id: true } });
      return ja !== null;
    },
    async debitar(account, item, reference) {
      const r = await spendCredits(account, item, 1, reference, { source: "real" });
      return r.ok ? { ok: true, charged: r.charged } : { ok: false, saldo: r.balance };
    },
    async refund(account, item, credits, reference) {
      if (credits <= 0) return;
      await db.$transaction(async (tx) => {
        const ja = await tx.creditMovement.findUnique({ where: { accountId_reference: { accountId: account, reference } } });
        if (ja) return;
        const balanceRow = await tx.creditBalance.upsert({ where: { accountId: account }, update: LOCK_BALANCE_ROW, create: { accountId: account, balance: 0 } });
        const after = balanceRow.balance + credits;
        await tx.creditBalance.update({ where: { accountId: account }, data: { balance: after } });
        await tx.creditMovement.create({ data: { accountId: account, type: "reembolso", credits, item, reference, balanceAfter: after } });
      });
    },
    async gravar(a) {
      await db.domainAnalysis.create({
        data: {
          accountId: a.accountId,
          profileId: a.perfilId,
          reference: a.reference,
          domain: a.dominio,
          country: a.pais,
          overviewJson: a.visao ? JSON.stringify(a.visao) : null,
          backlinksJson: a.backlinks ? JSON.stringify(a.backlinks) : null,
          unsubscribed: a.withoutSignature,
          credits: a.creditos,
          costMicroUsd: a.costMicroUsd,
          doneAt: a.feitaEm,
        },
      });
    },
  };
}

export async function analyzeAccountDomain(accountId: string, request: { dominio: unknown; pais: unknown; chave: string }, profileId?: string): Promise<AnalysisResult> {
  if (!isDomainCountry(request.pais)) return { ok: false, codigo: "invalido" };
  const profile = await db.googleProfile.findFirst({
    where: { accountId, active: true, ...(profileId ? { id: profileId } : {}) },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { id: true },
  });
  return analyzeDomain({ accountId, perfilId: profile?.id ?? null, dominio: request.dominio, pais: request.pais, chave: request.chave }, storeDeps(accountId));
}
