import {
  resultReviews,
  resultCompetitors,
  resultSegment,
  ENDPOINTS_PRE,
  listingFromBody,
  QUEUED,
  reviewsRequest,
  competitorsRequest,
  listingRequest,
  postsRequest,
  resultPosts,
  firstResult,
  NO_RESULTS,
  firstTask,
  hasFaq,
} from "./dataforseo";
import { charge } from "./price";
import type { Readings, Request } from "./types";

export const TASKS_TIMEOUT_MS = 60_000;
const TASKS_INTERVAL_MS = 3_000;

type PreAnalysisReference = `pre-analise:${string}`;

type ApiResponse = { ok: boolean; corpo: unknown; erro: string | null };

export type DepsPreReal = {
  credentials: () => boolean;
  saldo: (accountId: string) => Promise<number>;
  alreadyCharged: (accountId: string, reference: string) => Promise<boolean>;
  chamar: (endpoint: string, body?: unknown[]) => Promise<ApiResponse>;
  readSite: (url: string) => Promise<string | null>;
  agora: () => number;
  wait: (ms: number) => Promise<void>;
  debitar: (accountId: string, request: Request, reference: PreAnalysisReference) => Promise<{ ok: true; charged: number } | { ok: false; saldo: number }>;
};

export type LivePreAnalysisCode = "invalido" | "repetida" | "sem_acesso" | "nao_achou" | "api" | "demorou";

export type LivePreAnalysisFailure = { ok: false; codigo: LivePreAnalysisCode } | { ok: false; codigo: "saldo"; saldo: number; preco: number };

export type LivePreAnalysisResult = { ok: true; readings: Readings; charged: number } | LivePreAnalysisFailure;

const KEY = /^[A-Za-z0-9_-]{8,80}$/;

export function preAnalysisReference(request: Request, key: string): PreAnalysisReference {
  return `pre-analise:${request.profundidade}:${request.placeId}:${key}`;
}

class Failure extends Error {
  constructor(readonly code: LivePreAnalysisCode) {
    super(code);
  }
}

function taskStatus(body: unknown): number | null {
  const s = firstTask(body).status_code;
  return typeof s === "number" ? s : null;
}

async function postTask(deps: DepsPreReal, endpoint: string, body: unknown[]): Promise<string> {
  const r = await deps.chamar(endpoint, body);
  const status = taskStatus(r.corpo);
  const id = firstTask(r.corpo).id;
  if (!r.ok || (status !== 20100 && status !== 20000) || typeof id !== "string") throw new Failure("api");
  return id;
}

async function awaitTask(deps: DepsPreReal, reading: string, id: string, limit: number, signal: { stopped: boolean }): Promise<unknown> {
  for (;;) {
    if (signal.stopped) throw new Failure("api");
    const r = await deps.chamar(`${reading}${encodeURIComponent(id)}`);
    const status = taskStatus(r.corpo);
    if (r.ok && status === 20000) return firstResult(r.corpo) ?? { items: [] };
    if (r.ok && status === NO_RESULTS) return { items: [] };
    if (!r.ok || status === null || !QUEUED.has(status)) throw new Failure("api");
    if (deps.agora() + TASKS_INTERVAL_MS > limit) throw new Failure("demorou");
    await deps.wait(TASKS_INTERVAL_MS);
  }
}

async function siteHasFaq(deps: DepsPreReal, site: string | null): Promise<boolean> {
  if (!site) return false;
  try {
    const html = await deps.readSite(site);
    return html ? hasFaq(html) : false;
  } catch {
    return false;
  }
}

type Input = { accountId: string; pedido: Request; chave: string; language: string };

export function readLivePreAnalysis(input: Input, deps: DepsPreReal): Promise<LivePreAnalysisResult> {
  return paidPreAnalysis(input, deps, async (readings) => ({ readings }));
}

export async function paidPreAnalysis<Document extends object>(
  input: Input,
  deps: DepsPreReal,
  write: (readings: Readings) => Promise<Document>,
): Promise<({ ok: true; charged: number } & Document) | LivePreAnalysisFailure> {
  const { accountId, pedido: request, chave: key } = input;
  if (!KEY.test(key)) return { ok: false, codigo: "invalido" };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };
  const price = charge(request.profundidade).credits;
  const reference = preAnalysisReference(request, key);
  const read = await takeReadings(input, { reference, price }, deps);
  if (!read.ok) return read;
  const document = await write(read.readings);
  const spend = await deps.debitar(accountId, request, reference).catch(() => null);
  if (!spend) return { ok: false, codigo: "api" };
  if (!spend.ok) return { ok: false, codigo: "saldo", saldo: spend.saldo, preco: price };
  if (spend.charged === 0 && price > 0) return { ok: false, codigo: "repetida" };
  return { ok: true, charged: spend.charged, ...document };
}

async function takeReadings(
  { accountId, pedido: request, language }: Input,
  { reference, price }: { reference: PreAnalysisReference; price: number },
  deps: DepsPreReal,
): Promise<{ ok: true; readings: Readings } | LivePreAnalysisFailure> {
  try {
    if (await deps.alreadyCharged(accountId, reference)) return { ok: false, codigo: "repetida" };
    const balance = await deps.saldo(accountId);
    if (balance < price) return { ok: false, codigo: "saldo", saldo: balance, preco: price };

    const info = listingRequest(request.placeId, language);
    const r = await deps.chamar(info.endpoint, info.body);
    const status = taskStatus(r.corpo);
    if (r.ok && status === NO_RESULTS) return { ok: false, codigo: "nao_achou" };
    if (!r.ok || status !== 20000) return { ok: false, codigo: "api" };
    const read = listingFromBody(r.corpo, request.placeId);
    if (!read) return { ok: false, codigo: "nao_achou" };

    const faq = siteHasFaq(deps, read.listing.site);
    let rest: Pick<Readings, "posts" | "avaliacoes" | "concorrentes" | "segment"> = { posts: null, avaliacoes: null, concorrentes: null };

    if (request.profundidade === "completa") {
      const limit = deps.agora() + TASKS_TIMEOUT_MS;
      const id = read.placeId ?? request.placeId;
      const pa = reviewsRequest(id, read.coordinate, language, read.listing.totalAvaliacoes);
      const pp = postsRequest(id, read.coordinate, language);
      const category = read.listing.categoria;
      const map = async () => {
        const nobody = { competitors: [], segment: null };
        if (!read.coordinate || !category) return nobody;
        const pm = competitorsRequest(category, read.coordinate, language);
        const rm = await deps.chamar(pm.endpoint, pm.body);
        const sm = taskStatus(rm.corpo);
        if (rm.ok && sm === NO_RESULTS) return nobody;
        if (!rm.ok || sm !== 20000) throw new Failure("api");
        const found = firstResult(rm.corpo);
        return { competitors: resultCompetitors(found, read), segment: resultSegment(found, read) };
      };
      const signal = { stopped: false };
      const stop = (e: unknown): never => {
        signal.stopped = true;
        throw e;
      };
      const [reviews, posts, around] = await Promise.all([
        postTask(deps, pa.endpoint, pa.body)
          .then((id) => awaitTask(deps, ENDPOINTS_PRE.reviewsGet, id, limit, signal))
          .then(resultReviews)
          .catch(stop),
        postTask(deps, pp.endpoint, pp.body)
          .then((id) => awaitTask(deps, ENDPOINTS_PRE.updatesGet, id, limit, signal))
          .then(resultPosts)
          .catch(stop),
        map().catch(stop),
      ]);
      rest = { posts, avaliacoes: reviews, concorrentes: around.competitors, segment: around.segment };
    }

    const readings: Readings = { listing: { ...read.listing, faqNoSite: await faq }, ...rest, readAt: new Date(deps.agora()).toISOString() };
    return { ok: true, readings };
  } catch (e) {
    if (e instanceof Failure) return { ok: false, codigo: e.code };
    return { ok: false, codigo: "api" };
  }
}
