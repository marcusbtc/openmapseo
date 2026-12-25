import type { Target } from "@/features/extension/target";
import { chargedWork } from "@/features/gbp/charged-work";
import { keepRunOpen } from "@/platform/hosted/paid-scope";

import { aggregateCategories, analyzeReviews, analyzePosts, readHotel, readProfile } from "./analyses";
import { targetMatches, targetKey, engineCost, reviewsLimit, type Motor } from "./prices";

export const CACHE_TTL_DAYS = 7;
export const TASK_TIMEOUT_MS = 3 * 60 * 60 * 1000;

const NO_RESULTS = 40102;
export const POSTS_READ = 40;

export function livePostsCostMicro(returned: number): number {
  return 1500 + 750 * Math.max(1, Math.ceil(Math.max(0, returned) / 10));
}

const ENDPOINTS = {
  reviewsPost: "business_data/google/reviews/task_post",
  reviewsGet: "business_data/google/reviews/task_get/",
  updatesPost: "business_data/google/my_business_updates/task_post",
  updatesGet: "business_data/google/my_business_updates/task_get/",
  maps: "serp/google/maps/live/advanced",
  info: "business_data/google/my_business_info/live",
  hotelSearch: "business_data/google/hotel_searches/live",
  hotelInfo: "business_data/google/hotel_info/live/advanced",
} as const;

type ApiResponse = { ok: boolean; body: unknown; costMicroUsd: number; error: string | null };
export type CallFn = (endpoint: string, body?: unknown) => Promise<ApiResponse>;

export type Status = "rodando" | "pronta" | "falhou";

export type LogEntry = {
  id: string;
  accountId: string;
  engine: Motor;
  targetKey: string;
  target: Target;
  key: string;
  status: Status;
  task: { endpoint: string; id: string } | null;
  result: unknown;
  credits: number;
  costMicroUsd: number;
  error: string | null;
  createdAt: Date;
};

type EngineReference = `motor:${string}`;

export type FlowDeps = {
  now: () => Date;
  call: CallFn;
  byKey: (accountId: string, key: string) => Promise<LogEntry | null>;
  porId: (accountId: string, id: string) => Promise<LogEntry | null>;
  emCache: (accountId: string, motor: Motor, targetKey: string, since: Date) => Promise<LogEntry | null>;
  create: (data: Omit<LogEntry, "id">) => Promise<LogEntry>;
  update: (id: string, patch: Partial<LogEntry>) => Promise<LogEntry>;
  debit: (accountId: string, credits: number, reference: EngineReference, motor: Motor, target: Target) => Promise<{ ok: true; charged: number } | { ok: false; balance: number; requested: number }>;
  adjustCallCost: (accountId: string, taskId: string, costMicroUsd: number) => Promise<void>;
  refund: (accountId: string, credits: number, reference: string, motor: Motor) => Promise<void>;
};

export type HomeResult =
  | { ok: true; registro: LogEntry; charged: number; doCache: boolean }
  | { ok: false; codigo: "alvo" | "confirmar"; custo: number }
  | { ok: false; codigo: "saldo"; custo: number; saldo: number };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const tarefa0 = (body: unknown) => obj((obj(body).tasks as unknown[] | undefined)?.[0]);
const resultado0 = (body: unknown) => (tarefa0(body).result as unknown[] | undefined)?.[0] ?? null;

function place(target: Target) {
  return target.placeId ? { place_id: target.placeId } : { cid: target.cid };
}
function placeKeyword(target: Target) {
  return target.placeId ? `place_id:${target.placeId}` : `cid:${target.cid}`;
}
const radius = (target: Target) => `${target.latitude!.toFixed(7)},${target.longitude!.toFixed(7)},200`;
const point = (target: Target) => `${target.latitude!.toFixed(7)},${target.longitude!.toFixed(7)}`;
const zoom = (target: Target, z: number) => `${target.latitude!.toFixed(7)},${target.longitude!.toFixed(7)},${z}z`;

class ApiFailure extends Error {}

async function callOrFail(call: CallFn, endpoint: string, body: unknown, spend: { micro: number }) {
  const r = await call(endpoint, body);
  spend.micro += r.costMicroUsd;
  const code = tarefa0(r.body).status_code;
  if (!r.ok || (code !== 20000 && code !== 20100)) throw new ApiFailure(r.error ?? `tarefa ${String(code ?? "?")}`);
  return r.body;
}

function normal(t: string) {
  return t.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
}

async function runLive(motor: Motor, target: Target, call: CallFn, spend: { micro: number }): Promise<unknown> {
  if (motor === "categorias-palavra") {
    const body = await callOrFail(call, ENDPOINTS.maps, [{ keyword: target.keyword, location_coordinate: zoom(target, 14), language_code: "en", depth: 20 }], spend);
    return aggregateCategories(obj(resultado0(body)).items, null, target.keyword);
  }
  if (motor === "categorias-perfil") {
    const info = await callOrFail(call, ENDPOINTS.info, [{ keyword: placeKeyword(target), location_coordinate: radius(target), language_code: "en" }], spend);
    const profile = readProfile(resultado0(info));
    if (!profile?.principal) throw new ApiFailure("perfil sem categoria");
    const map = await callOrFail(call, ENDPOINTS.maps, [{ keyword: profile.principal, location_coordinate: zoom(target, 15), language_code: "en", depth: 20 }], spend);
    return aggregateCategories(obj(resultado0(map)).items, { ...profile, cid: profile.cid ?? target.cid }, profile.principal);
  }
  if (motor === "hotel") {
    const search = await callOrFail(call, ENDPOINTS.hotelSearch, [{ keyword: target.name, location_coordinate: point(target), language_code: "en" }], spend);
    const items = (obj(resultado0(search)).items as unknown[] | undefined)?.map(obj).filter((i) => typeof i.hotel_identifier === "string") ?? [];
    const targetName = normal(target.name ?? "");
    const finding = items.find((i) => normal(String(i.title ?? "")) === targetName) ?? items.find((i) => targetName && normal(String(i.title ?? "")).includes(targetName)) ?? items[0];
    if (!finding) throw new ApiFailure("hotel não encontrado");
    const info = await callOrFail(call, ENDPOINTS.hotelInfo, [{ hotel_identifier: finding.hotel_identifier, location_coordinate: point(target), language_code: "en" }], spend);
    return readHotel(resultado0(info));
  }
  throw new Error(`engine without live mode: ${motor}`);
}

function taskBody(motor: Motor, target: Target) {
  if (motor === "avaliacoes") {
    return { endpoint: ENDPOINTS.reviewsPost, leitura: ENDPOINTS.reviewsGet, corpo: [{ ...place(target), location_coordinate: radius(target), language_code: "en", depth: reviewsLimit(target), sort_by: "newest" }] };
  }
  if (motor === "postagens") {
    return { endpoint: ENDPOINTS.updatesPost, leitura: ENDPOINTS.updatesGet, corpo: [{ keyword: placeKeyword(target), location_coordinate: radius(target), language_code: "en", depth: POSTS_READ }] };
  }
  return null;
}

const reference = (r: { engine: Motor; key: string }): EngineReference => `motor:${r.engine}:${r.key}`;

async function fail(reg: LogEntry, error: string, costMicroUsd: number, deps: FlowDeps) {
  await deps.refund(reg.accountId, reg.credits, `reembolso:${reference(reg)}`, reg.engine);
  return deps.update(reg.id, { status: "falhou", error: error.slice(0, 200), costMicroUsd });
}

export async function start(
  input: { accountId: string; motor: Motor; alvo: Target | null; chave: string; confirmedCost: number },
  deps: FlowDeps,
): Promise<HomeResult> {
  const { accountId, motor, alvo, chave } = input;
  if (!targetMatches(motor, alvo) || !/^[A-Za-z0-9_-]{2,64}$/.test(chave)) return { ok: false, codigo: "alvo", custo: alvo ? engineCost(motor, alvo) : 0 };
  const cost = engineCost(motor, alvo);
  const repeated = await deps.byKey(accountId, chave);
  if (repeated) return { ok: true, registro: repeated, charged: 0, doCache: false };
  const keyOfTarget = targetKey(motor, alvo);
  const since = new Date(deps.now().getTime() - CACHE_TTL_DAYS * 86_400_000);
  const cache = await deps.emCache(accountId, motor, keyOfTarget, since);
  if (cache) return { ok: true, registro: cache, charged: 0, doCache: true };
  if (input.confirmedCost !== cost) return { ok: false, codigo: "confirmar", custo: cost };

  const paid = reference({ engine: motor, key: chave });
  return chargedWork(
    { reference: paid, book: () => deps.debit(accountId, cost, paid, motor, alvo), refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference, motor) },
    ({ balance }): HomeResult => ({ ok: false, codigo: "saldo", custo: cost, saldo: balance }),
    async ({ charged }): Promise<HomeResult> => {
      let reg: LogEntry;
      try {
        reg = await deps.create({ accountId, engine: motor, targetKey: keyOfTarget, target: alvo, key: chave, status: "rodando", task: null, result: null, credits: cost, costMicroUsd: 0, error: null, createdAt: deps.now() });
      } catch {
        const other = await deps.byKey(accountId, chave);
        if (other) return { ok: true, registro: other, charged: 0, doCache: false };
        throw new Error("could not record the analysis");
      }
      return { ok: true, registro: await run(reg, deps), charged, doCache: false };
    },
  );
}

async function run(reg: LogEntry, deps: FlowDeps): Promise<LogEntry> {
  const { engine: motor, target: alvo } = reg;
  const spend = { micro: 0 };
  const task = taskBody(motor, alvo);
  try {
    if (task) {
      const body = await callOrFail(deps.call, task.endpoint, task.corpo, spend);
      const id = tarefa0(body).id;
      if (typeof id !== "string") throw new ApiFailure("tarefa sem id");
      const waiting = await deps.update(reg.id, { task: { endpoint: task.leitura, id }, costMicroUsd: spend.micro });
      keepRunOpen(reference(reg));
      return waiting;
    }
    const result = await runLive(motor, alvo, deps.call, spend);
    return await deps.update(reg.id, { status: "pronta", result, costMicroUsd: spend.micro });
  } catch (e) {
    return fail(reg, e instanceof Error ? e.message : "falha", spend.micro, deps);
  }
}

export async function advance(accountId: string, id: string, deps: FlowDeps): Promise<LogEntry | null> {
  const reg = await deps.porId(accountId, id);
  if (!reg || reg.status !== "rodando" || !reg.task) return reg;
  if (deps.now().getTime() - reg.createdAt.getTime() > TASK_TIMEOUT_MS) return fail(reg, "prazo da tarefa", reg.costMicroUsd, deps);
  const r = await deps.call(`${reg.task.endpoint}${encodeURIComponent(reg.task.id)}`);
  const code = tarefa0(r.body).status_code;
  if (r.ok && (code === 40601 || code === 40602 || code === 20100)) return reg;
  const empty = r.ok && code === NO_RESULTS;
  if (!empty && (!r.ok || code !== 20000)) return fail(reg, r.error ?? `tarefa ${String(code ?? "?")}`, reg.costMicroUsd, deps);
  const raw = empty ? { items: [] } : resultado0(r.body);
  if (reg.engine === "avaliacoes") return deps.update(reg.id, { status: "pronta", result: analyzeReviews(raw) });
  const items = obj(raw).items;
  const costMicroUsd = livePostsCostMicro(Array.isArray(items) ? items.length : 0);
  if (costMicroUsd !== reg.costMicroUsd) await deps.adjustCallCost(reg.accountId, reg.task.id, costMicroUsd);
  return deps.update(reg.id, { status: "pronta", result: analyzePosts(raw, deps.now()), costMicroUsd });
}
