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
  domain: string;
  country: DomainCountry;
  overview: OverviewReading | null;
  backlinks: BacklinksReading | null;
  withoutSignature: boolean;
  checkedAt: Date;
};

type HistoryPoint = { checkedAt: Date; traffic: number | null; keywords: number | null; authority: number | null; domains: number | null };

export type DomainState = {
  profileId: string | null;
  profileDomain: string | null;
  profileCountry: DomainCountry;
  balance: number;
  configured: boolean;
  current: AnalysisView | null;
  history: HistoryPoint[];
  recent: Array<{ domain: string; checkedAt: Date }>;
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

function view(l: Row): AnalysisView {
  return {
    domain: l.domain,
    country: isDomainCountry(l.country) ? l.country : "BR",
    overview: json<OverviewReading>(l.overviewJson),
    backlinks: json<BacklinksReading>(l.backlinksJson),
    withoutSignature: l.unsubscribed,
    checkedAt: l.doneAt,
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
  const recentItems: DomainState["recent"] = [];
  for (const u of latestItems) {
    if (seenItems.has(u.domain)) continue;
    seenItems.add(u.domain);
    recentItems.push({ domain: u.domain, checkedAt: u.doneAt });
    if (recentItems.length >= MAX_RECENT) break;
  }

  const ownDomain = ownFirst ? measurableDomain(profileDomain) : null;
  const ownAnalysis = ownDomain && !request ? await db.domainAnalysis.findFirst({ where: { ...fromClient, domain: ownDomain }, select: { id: true } }) : null;
  const chosen = normalizeDomain(request ?? "") ?? (ownAnalysis ? ownDomain : null) ?? recentItems[0]?.domain ?? null;
  const latest = chosen ? await db.domainAnalysis.findFirst({ where: { ...fromClient, domain: chosen }, orderBy: { doneAt: "desc" }, select: { country: true } }) : null;
  const rows = latest
    ? await db.domainAnalysis.findMany({ where: { ...fromClient, domain: chosen!, country: latest.country }, orderBy: { doneAt: "desc" }, take: MAX_HISTORY })
    : [];
  const views = rows.map(view);
  return {
    profileId: profile?.id ?? null,
    profileDomain,
    profileCountry,
    balance: balance,
    configured: dataForSeoCredentials() !== null,
    current: views[0] ?? null,
    history: views.map((v) => ({
      checkedAt: v.checkedAt,
      traffic: v.overview?.organic.traffic ?? null,
      keywords: v.overview?.organic.keywords ?? null,
      authority: v.backlinks?.authority ?? null,
      domains: v.backlinks?.domains ?? null,
    })),
    recent: recentItems,
  };
}

const MAX_COMPARED = 6;

export type DomainBoard = { state: DomainState; own: string | null; compared: AnalysisView[] };

export async function readDomainBoard(accountId: string, request: string | null, profileId: string | null): Promise<DomainBoard> {
  const state = await readDomainState(accountId, request, profileId, { ownFirst: true });
  const own = measurableDomain(state.profileDomain);
  const others = state.recent.map((recent) => recent.domain);
  const wanted = [...new Set([state.current?.domain, own, ...others].filter((domain): domain is string => Boolean(domain)))].slice(0, MAX_COMPARED);
  const rows = await Promise.all(wanted.map((domain) => db.domainAnalysis.findFirst({ where: { accountId, profileId: state.profileId, domain }, orderBy: { doneAt: "desc" } })));
  return { state, own, compared: rows.filter((row) => row !== null).map(view) };
}

function storeDeps(accountId: string): AnalysisDeps {
  return {
    agora: () => new Date(),
    credentials: () => dataForSeoCredentials() !== null,
    chamar: (request) => callDataForSeoLogged(accountId, request, QUOTED_COST_MICRO[request.part], { ignoreLogFailure: true }),
    async alreadyStored(account, reference) {
      const existing = await db.domainAnalysis.findUnique({ where: { accountId_reference: { accountId: account, reference } }, select: { id: true } });
      return existing !== null;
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
          profileId: a.profileId,
          reference: a.reference,
          domain: a.domain,
          country: a.country,
          overviewJson: a.overview ? JSON.stringify(a.overview) : null,
          backlinksJson: a.backlinks ? JSON.stringify(a.backlinks) : null,
          unsubscribed: a.withoutSignature,
          credits: a.credits,
          costMicroUsd: a.costMicroUsd,
          doneAt: a.checkedAt,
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
