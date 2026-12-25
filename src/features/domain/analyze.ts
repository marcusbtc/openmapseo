import { chargedWork, logFailedRefund, type Charge, type Paid } from "@/features/gbp/charged-work";
import { quote } from "@/features/gbp/prices";

import {
  readBacklinksList,
  readPages,
  readBacklinksSummary,
  readOverview,
  normalizeDomain,
  backlinksRequests,
  overviewRequests,
  overallStatus,
  taskStatus,
  NO_SIGNATURE_STATUS,
  type BacklinksReading,
  type OverviewReading,
  type DomainCountry,
  type DomainRequest,
} from "./read";

type CallResponse = { ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null };

export type StoredAnalysis = {
  accountId: string;
  profileId: string | null;
  reference: string;
  domain: string;
  country: DomainCountry;
  overview: OverviewReading | null;
  backlinks: BacklinksReading | null;
  withoutSignature: boolean;
  credits: number;
  costMicroUsd: number;
  checkedAt: Date;
};

export type AnalysisDeps = {
  agora: () => Date;
  credentials: () => boolean;
  chamar: (request: DomainRequest) => Promise<CallResponse>;
  alreadyStored: (accountId: string, reference: string) => Promise<boolean>;
  debitar: (accountId: string, item: Item, reference: DomainReference) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund: (accountId: string, item: Item, credits: number, reference: string) => Promise<void>;
  gravar: (a: StoredAnalysis) => Promise<void>;
};

export type AnalysisResult =
  | { ok: true; domain: string; overview: boolean; backlinks: boolean; withoutSignature: boolean; charged: number; repeated: boolean }
  | { ok: false; codigo: "saldo"; balance: number; cost: number }
  | { ok: false; codigo: "sem_assinatura" }
  | { ok: false; codigo: "sem_acesso" | "dominio" | "invalido" | "api" };

type Item = "dominioVisao" | "dominioBacklinks";
type DomainReference = `dominio:${string}`;

export function analysisCost(): number {
  return quote("dominioVisao") + quote("dominioBacklinks");
}

async function safeCall(deps: AnalysisDeps, request: DomainRequest): Promise<CallResponse> {
  try {
    return await deps.chamar(request);
  } catch (e) {
    return { ok: false, corpo: null, costMicroUsd: 0, erro: e instanceof Error ? e.message.slice(0, 200) : "falha" };
  }
}

export async function analyzeDomain(
  input: { accountId: string; perfilId: string | null; dominio: unknown; pais: DomainCountry; chave: string },
  deps: AnalysisDeps,
): Promise<AnalysisResult> {
  const { accountId, perfilId: profileId, pais: country, chave: key } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return { ok: false, codigo: "invalido" };
  const domain = normalizeDomain(input.dominio);
  if (!domain) return { ok: false, codigo: "dominio" };

  const reference: DomainReference = `dominio:${key}`;
  if (await deps.alreadyStored(accountId, reference)) return { ok: true, domain: domain, overview: true, backlinks: true, withoutSignature: false, charged: 0, repeated: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  const charge = (item: Item, part: DomainReference): Charge<{ ok: false; saldo: number }> => ({
    reference: part,
    book: () => deps.debitar(accountId, item, part),
    refund: (credits, refundReference) => deps.refund(accountId, item, credits, refundReference),
  });
  const short = (balance: number): AnalysisResult => ({ ok: false, codigo: "saldo", balance, cost: analysisCost() });
  return chargedWork(charge("dominioVisao", `${reference}:visao`), ({ saldo: balance }) => short(balance), (overview) =>
    chargedWork(
      charge("dominioBacklinks", `${reference}:backlinks`),
      ({ saldo: balance }) => short(balance + overview.charged),
      (backlinks) => readAndStore({ accountId, profileId, domain, country, reference }, { overview, backlinks }, deps),
    ).catch((): AnalysisResult => ({ ok: false, codigo: "api" })),
  );
}

async function keptOf(part: Paid, delivered: boolean, reference: string): Promise<number> {
  if (delivered) return part.charged;
  try {
    return part.charged - (await part.giveBack(part.charged));
  } catch (error) {
    logFailedRefund(reference)(error);
    return 0;
  }
}

async function readAndStore(
  { accountId, profileId, domain, country, reference }: { accountId: string; profileId: string | null; domain: string; country: DomainCountry; reference: string },
  paid: { overview: Paid; backlinks: Paid },
  deps: AnalysisDeps,
): Promise<AnalysisResult> {
  if (paid.overview.charged === 0 && paid.backlinks.charged === 0 && analysisCost() > 0) return { ok: true, domain: domain, overview: true, backlinks: true, withoutSignature: false, charged: 0, repeated: true };

  const requests = [...overviewRequests(domain, country), ...backlinksRequests(domain)];
  const responses = await Promise.all(requests.map((p) => safeCall(deps, p)));
  const by = Object.fromEntries(requests.map((p, i) => [p.part, responses[i]!])) as Record<DomainRequest["part"], CallResponse>;
  const costMicroUsd = responses.reduce((s, r) => s + r.costMicroUsd, 0);

  const taskOk = (r: CallResponse) => r.ok && (taskStatus(r.corpo) ?? 20000) === 20000;
  const organic = taskOk(by.visao) ? readOverview(by.visao.corpo) : null;
  const overview: OverviewReading | null = organic ? { organic: organic, pages: taskOk(by.paginas) ? readPages(by.paginas.corpo) : [] } : null;
  const summary = taskOk(by.resumo) ? readBacklinksSummary(by.resumo.corpo) : null;
  const backlinks: BacklinksReading | null = summary ? { ...summary, items: taskOk(by.lista) ? readBacklinksList(by.lista.corpo) : [] } : null;
  const withoutSignature = !backlinks && [by.resumo, by.lista].some((r) => taskStatus(r.corpo) === NO_SIGNATURE_STATUS || overallStatus(r.corpo) === NO_SIGNATURE_STATUS);

  if (!overview && !backlinks) return withoutSignature ? { ok: false, codigo: "sem_assinatura" } : { ok: false, codigo: "api" };
  const credits = (await keptOf(paid.overview, overview !== null, reference)) + (await keptOf(paid.backlinks, backlinks !== null, reference));
  try {
    await deps.gravar({ accountId, profileId, reference, domain: domain, country, overview: overview, backlinks, withoutSignature, credits: credits, costMicroUsd, checkedAt: deps.agora() });
  } catch {
    await paid.overview.giveBack(paid.overview.charged, "reembolso-gravar");
    await paid.backlinks.giveBack(paid.backlinks.charged, "reembolso-gravar");
    return { ok: false, codigo: "api" };
  }
  return { ok: true, domain: domain, overview: Boolean(overview), backlinks: Boolean(backlinks), withoutSignature, charged: credits, repeated: false };
}
