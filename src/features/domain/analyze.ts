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
  perfilId: string | null;
  reference: string;
  dominio: string;
  pais: DomainCountry;
  visao: OverviewReading | null;
  backlinks: BacklinksReading | null;
  withoutSignature: boolean;
  creditos: number;
  costMicroUsd: number;
  feitaEm: Date;
};

export type AnalysisDeps = {
  agora: () => Date;
  credentials: () => boolean;
  chamar: (request: DomainRequest) => Promise<CallResponse>;
  alreadyStored: (accountId: string, reference: string) => Promise<boolean>;
  debitar: (accountId: string, item: Item, reference: string) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
  refund: (accountId: string, item: Item, credits: number, reference: string) => Promise<void>;
  gravar: (a: StoredAnalysis) => Promise<void>;
};

export type AnalysisResult =
  | { ok: true; dominio: string; visao: boolean; backlinks: boolean; withoutSignature: boolean; charged: number; repetida: boolean }
  | { ok: false; codigo: "saldo"; saldo: number; custo: number }
  | { ok: false; codigo: "sem_assinatura" }
  | { ok: false; codigo: "sem_acesso" | "dominio" | "invalido" | "api" };

type Item = "dominioVisao" | "dominioBacklinks";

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
  const { accountId, perfilId, pais, chave } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(chave)) return { ok: false, codigo: "invalido" };
  const domain = normalizeDomain(input.dominio);
  if (!domain) return { ok: false, codigo: "dominio" };

  const reference = `dominio:${chave}`;
  if (await deps.alreadyStored(accountId, reference)) return { ok: true, dominio: domain, visao: true, backlinks: true, withoutSignature: false, charged: 0, repetida: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  const overviewRef = `${reference}:visao`;
  const refBacklinks = `${reference}:backlinks`;
  const giveBack = async (item: Item, credits: number, ref: string) => {
    try {
      await deps.refund(accountId, item, credits, ref);
    } catch {
    }
  };
  const cost = analysisCost();
  const overviewDelta = await deps.debitar(accountId, "dominioVisao", overviewRef);
  if (!overviewDelta.ok) return { ok: false, codigo: "saldo", saldo: overviewDelta.saldo, custo: cost };
  let dBack: Awaited<ReturnType<AnalysisDeps["debitar"]>>;
  try {
    dBack = await deps.debitar(accountId, "dominioBacklinks", refBacklinks);
  } catch {
    await giveBack("dominioVisao", overviewDelta.charged, `reembolso:${overviewRef}`);
    return { ok: false, codigo: "api" };
  }
  if (!dBack.ok) {
    await giveBack("dominioVisao", overviewDelta.charged, `reembolso:${overviewRef}`);
    return { ok: false, codigo: "saldo", saldo: dBack.saldo + overviewDelta.charged, custo: cost };
  }
  if (overviewDelta.charged === 0 && dBack.charged === 0 && cost > 0) return { ok: true, dominio: domain, visao: true, backlinks: true, withoutSignature: false, charged: 0, repetida: true };

  const requests = [...overviewRequests(domain, pais), ...backlinksRequests(domain)];
  const responses = await Promise.all(requests.map((p) => safeCall(deps, p)));
  const by = Object.fromEntries(requests.map((p, i) => [p.parte, responses[i]!])) as Record<DomainRequest["parte"], CallResponse>;
  const costMicroUsd = responses.reduce((s, r) => s + r.costMicroUsd, 0);

  const taskOk = (r: CallResponse) => r.ok && (taskStatus(r.corpo) ?? 20000) === 20000;
  const organic = taskOk(by.visao) ? readOverview(by.visao.corpo) : null;
  const overview: OverviewReading | null = organic ? { organic: organic, pages: taskOk(by.paginas) ? readPages(by.paginas.corpo) : [] } : null;
  const summary = taskOk(by.resumo) ? readBacklinksSummary(by.resumo.corpo) : null;
  const backlinks: BacklinksReading | null = summary ? { ...summary, items: taskOk(by.lista) ? readBacklinksList(by.lista.corpo) : [] } : null;
  const withoutSignature = !backlinks && [by.resumo, by.lista].some((r) => taskStatus(r.corpo) === NO_SIGNATURE_STATUS || overallStatus(r.corpo) === NO_SIGNATURE_STATUS);

  if (!overview) await giveBack("dominioVisao", overviewDelta.charged, `reembolso:${overviewRef}`);
  if (!backlinks) await giveBack("dominioBacklinks", dBack.charged, `reembolso:${refBacklinks}`);
  if (!overview && !backlinks) return withoutSignature ? { ok: false, codigo: "sem_assinatura" } : { ok: false, codigo: "api" };

  const credits = (overview ? overviewDelta.charged : 0) + (backlinks ? dBack.charged : 0);
  try {
    await deps.gravar({ accountId, perfilId, reference, dominio: domain, pais, visao: overview, backlinks, withoutSignature, creditos: credits, costMicroUsd, feitaEm: deps.agora() });
  } catch {
    if (overview) await giveBack("dominioVisao", overviewDelta.charged, `reembolso-gravar:${overviewRef}`);
    if (backlinks) await giveBack("dominioBacklinks", dBack.charged, `reembolso-gravar:${refBacklinks}`);
    return { ok: false, codigo: "api" };
  }
  return { ok: true, dominio: domain, visao: Boolean(overview), backlinks: Boolean(backlinks), withoutSignature, charged: credits, repetida: false };
}
