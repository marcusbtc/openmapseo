import "server-only";

import { businessCountry } from "@/features/citations/nap";
import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { db } from "@/platform/db/db";
import { readBalance } from "@/features/gbp/balance";
import { refundCharge, spendCredits } from "@/features/gbp/charges";
import { dataForSeoCredentials } from "@/features/engines/store";
import { measurableDomain } from "@/features/organic-rank/read";
import { siteDomain } from "@/features/reports/format";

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
  profileId: string | null;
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

export async function readDomainState(accountId: string, request: string | null, profileId: string | null, { ownFirst = false }: { ownFirst?: boolean } = {}): Promise<DomainState> {
  const [profile, balance] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: { id: true, site: true, phone: true, address: true } }) : null,
    readBalance(accountId),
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

  const ownDomain = ownFirst ? measurableDomain(profileDomain) : null;
  const ownAnalysis = ownDomain && !request ? await db.domainAnalysis.findFirst({ where: { ...fromClient, domain: ownDomain }, select: { id: true } }) : null;
  const chosen = normalizeDomain(request ?? "") ?? (ownAnalysis ? ownDomain : null) ?? recentItems[0]?.dominio ?? null;
  const latest = chosen ? await db.domainAnalysis.findFirst({ where: { ...fromClient, domain: chosen }, orderBy: { doneAt: "desc" }, select: { country: true } }) : null;
  const rows = latest
    ? await db.domainAnalysis.findMany({ where: { ...fromClient, domain: chosen!, country: latest.country }, orderBy: { doneAt: "desc" }, take: MAX_HISTORY })
    : [];
  const views = rows.map(vista);
  return {
    profileId: profile?.id ?? null,
    profileDomain,
    profileCountry,
    saldo: balance,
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

const MAX_COMPARED = 6;

export type DomainBoard = { state: DomainState; own: string | null; compared: AnalysisView[] };

export async function readDomainBoard(accountId: string, request: string | null, profileId: string | null): Promise<DomainBoard> {
  const state = await readDomainState(accountId, request, profileId, { ownFirst: true });
  const own = measurableDomain(state.profileDomain);
  const others = state.recentes.map((recent) => recent.dominio);
  const wanted = [...new Set([state.atual?.dominio, own, ...others].filter((domain): domain is string => Boolean(domain)))].slice(0, MAX_COMPARED);
  const rows = await Promise.all(wanted.map((domain) => db.domainAnalysis.findFirst({ where: { accountId, profileId: state.profileId, domain }, orderBy: { doneAt: "desc" } })));
  return { state, own, compared: rows.filter((row) => row !== null).map(vista) };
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
    refund: (account, item, credits, reference) => refundCharge(account, item, credits, reference),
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

export async function analyzeAccountDomain(accountId: string, request: { dominio: unknown; pais: unknown; chave: string }, profileId: string | null): Promise<AnalysisResult> {
  if (!isDomainCountry(request.pais)) return { ok: false, codigo: "invalido" };
  const profile = profileId ? await db.googleProfile.findFirst({ where: { accountId, active: true, id: profileId }, select: { id: true } }) : null;
  return analyzeDomain({ accountId, perfilId: profile?.id ?? null, dominio: request.dominio, pais: request.pais, chave: request.chave }, storeDeps(accountId));
}
