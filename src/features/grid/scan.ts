import { chargedWork } from "@/features/gbp/charged-work";
import { itemFromBody, sameProfile, readingRequest, type ReadingTarget } from "@/features/health/reading";
import { firstTaskStatus, NO_RESULTS, PROVIDER_DOWN, QUEUE_TIMEOUT, TASK_READY, type QueuedTask, type TaskArrived } from "@/platform/dataforseo/queue";
import { list, num, obj } from "@/platform/json";

import {
  gridCost,
  gridLevel,
  gridShape,
  gridSummary,
  LEVEL_DEPTH,
  shapeCells,
  shapePoints,
  STANDARD_DEPTH,
  type Center,
  type GridLevel,
  type GridPoint,
  type GridShape,
  type GridSize,
  type PinOffset,
  type SpacingMeters,
} from "./model";
import { movedCenter, readCenterInput, withinReach } from "./grid-center";

export const MAPS_QUEUE = { post: "serp/google/maps/task_post", get: "serp/google/maps/task_get/advanced/" } as const;
const MAPS_QUEUE_COST_MICRO = 600;
export const MAPS_LIVE = "serp/google/maps/live/advanced";
const MAPS_LIVE_COST_MICRO = 2_000;
const POINT_ZOOM = 14;
const COMPETITORS_LIMIT = 30;

export type LevelRoute =
  | { mode: "queue"; endpoints: typeof MAPS_QUEUE; costMicroUsd: number; depth: number }
  | { mode: "live"; endpoint: typeof MAPS_LIVE; costMicroUsd: number; depth: number };

export function levelRoute(level: GridLevel): LevelRoute {
  const depth = LEVEL_DEPTH[level];
  if (level === "standard") return { mode: "queue", endpoints: MAPS_QUEUE, costMicroUsd: MAPS_QUEUE_COST_MICRO, depth };
  return { mode: "live", endpoint: MAPS_LIVE, costMicroUsd: MAPS_LIVE_COST_MICRO, depth };
}

export function competitorsLimit(level: GridLevel): number {
  return Math.max(COMPETITORS_LIMIT, LEVEL_DEPTH[level]);
}

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" && Number.isFinite(v) ? String(v) : null);

function normalizeName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type MapItem = {
  rank: number;
  name: string;
  cid: string | null;
  placeId: string | null;
  category: string | null;
  rating: number | null;
  reviews: number | null;
};

export function mapItems(body: unknown, depth: number = STANDARD_DEPTH): MapItem[] {
  const task = obj(list(obj(body).tasks)[0]);
  const result = obj(list(task.result)[0]);
  const organicItems = list(result.items)
    .map(obj)
    .filter((item) => item.type === "maps_search" && str(item.title));
  const items = organicItems.map((item, i): MapItem => {
    const rating = obj(item.rating);
    const group = num(item.rank_group);
    return {
      rank: group !== null && group >= 1 ? Math.floor(group) : i + 1,
      name: str(item.title)!,
      cid: str(item.cid),
      placeId: str(item.place_id),
      category: str(item.category),
      rating: num(rating.value),
      reviews: num(rating.votes_count),
    };
  });
  return items.filter((item) => item.rank <= depth).sort((a, b) => a.rank - b.rank);
}

function pointItems(result: QueuedTask | undefined, depth: number): MapItem[] | null {
  if (!result?.ok) return null;
  const status = firstTaskStatus(result.corpo);
  if (status === NO_RESULTS) return [];
  if (status !== TASK_READY || list(obj(list(obj(result.corpo).tasks)[0]).result).length === 0) return null;
  return mapItems(result.corpo, depth);
}

export type Identity = { name: string; placeId: string | null; cid: string | null };

export function isProfiles(item: MapItem, profile: Identity): boolean {
  if (profile.cid && item.cid) return profile.cid === item.cid;
  if (profile.placeId && item.placeId) return profile.placeId === item.placeId;
  if (profile.cid || profile.placeId) return false;
  return normalizeName(item.name) !== "" && normalizeName(item.name) === normalizeName(profile.name);
}

function profileRank(items: readonly MapItem[], profile: Identity): number | null {
  return items.find((item) => isProfiles(item, profile))?.rank ?? null;
}

export function pointTask(keyword: string, point: Center, language: string, depth: number = STANDARD_DEPTH): Record<string, unknown> {
  return {
    keyword,
    location_coordinate: `${point.latitude.toFixed(7)},${point.longitude.toFixed(7)},${POINT_ZOOM}z`,
    language_code: language,
    depth,
  };
}

export function searchLanguage(locale: string | null | undefined): string {
  const base = (locale ?? "").toLowerCase().split(/[-_]/)[0];
  return /^[a-z]{2}$/.test(base) ? base : "pt";
}

export type ProfileCenter = Center & { placeId: string | null; cid: string | null };

export function infoCenter(body: unknown): ProfileCenter | null {
  const item = itemFromBody(body);
  if (!item) return null;
  const latitude = num(item.latitude);
  const longitude = num(item.longitude);
  if (latitude === null || longitude === null || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude, placeId: str(item.place_id), cid: str(item.cid) };
}

export type Competitor = {
  key: string;
  name: string;
  category: string | null;
  rating: number | null;
  reviews: number | null;
  ranks: Array<number | null>;
};

function itemKey(item: MapItem): string {
  if (item.cid) return `cid:${item.cid}`;
  if (item.placeId) return `place:${item.placeId}`;
  return `nome:${normalizeName(item.name)}`;
}

export function aggregateCompetitors(
  points: ReadonlyArray<{ row: number; column: number; items: readonly MapItem[] }>,
  size: number,
  profile: Identity,
  limit = COMPETITORS_LIMIT,
): Competitor[] {
  const byKey = new Map<string, Competitor>();
  points.forEach((point, index) => {
    for (const item of point.items) {
      if (isProfiles(item, profile)) continue;
      const key = itemKey(item);
      let current = byKey.get(key);
      if (!current) {
        current = { key, name: item.name, category: item.category, rating: item.rating, reviews: item.reviews, ranks: points.map(() => null) };
        byKey.set(key, current);
      }
      const before = current.ranks[index];
      if (before === null || before === undefined || item.rank < before) current.ranks[index] = item.rank;
    }
  });
  const medias = [...byKey.values()].map((c) => ({
    c,
    near: gridSummary(
      points.map((p, i) => ({ row: p.row, column: p.column, rank: c.ranks[i] ?? null })),
      size,
    ).nearbyAverage,
  }));
  medias.sort((a, b) => a.near - b.near || a.c.name.localeCompare(b.c.name));
  return medias.slice(0, limit).map((m) => m.c);
}

export type NewGridReading = {
  accountId: string;
  profileId: string;
  reference: string;
  keyword: string;
  size: GridSize;
  level: GridLevel;
  pins: PinOffset[] | null;
  spacing: SpacingMeters;
  center: ProfileCenter;
  gridCenter: Center | null;
  points: GridPoint[];
  competitors: Competitor[];
  credits: number;
  costMicroUsd: number;
  readAt: Date;
};

type ApiResponse = { ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null };

export type ArrivedPoint = { row: number; column: number; rank: number | null };

type GridReference = `grade:${string}`;

export type GridDeps = {
  agora: () => Date;
  credentials: () => boolean;
  chamar: (request: { endpoint: string; corpo: unknown }) => Promise<ApiResponse>;
  queue: (tasks: unknown[], level: GridLevel, arrived: TaskArrived) => Promise<QueuedTask[]>;
  pointArrived?: (point: ArrivedPoint) => void;
  same: (accountId: string, reference: string) => Promise<{ id: string } | null>;
  storedCenter: (accountId: string, profileId: string) => Promise<ProfileCenter | null>;
  debitar: (accountId: string, points: number, reference: GridReference, level: GridLevel) => Promise<{ ok: true; charged: number } | { ok: false; balance: number }>;
  refund: (accountId: string, credits: number, reference: string, level: GridLevel) => Promise<void>;
  gravar: (reading: NewGridReading) => Promise<{ id: string }>;
};

export type GridResult =
  | { ok: true; id: string; charged: number; repeated: boolean }
  | { ok: false; codigo: "saldo"; balance: number; request: number }
  | { ok: false; codigo: "sem_acesso" | "api" | "nao_achou" | "outro_perfil" | "sem_local" | "invalido" | "em_andamento" | "center_too_far" };

export type GridInput = {
  accountId: string;
  alvo: ReadingTarget;
  palavra: string;
  tamanho: number;
  chave: string;
  idioma: string;
  level?: unknown;
  pins?: unknown;
  spacingKm?: unknown;
  center?: unknown;
};

const KEYWORD_LIMIT = 80;

const fail = (codigo: "api" | "nao_achou" | "outro_perfil" | "sem_local" | "center_too_far"): GridResult => ({ ok: false, codigo });

export async function runGrid(input: GridInput, deps: GridDeps): Promise<GridResult> {
  const { accountId, alvo: target, chave: key } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return { ok: false, codigo: "invalido" };
  const shape = gridShape({ size: input.tamanho, pins: input.pins, spacingKm: input.spacingKm });
  const keyword = [...input.palavra.trim().replace(/\s+/g, " ")].slice(0, KEYWORD_LIMIT).join("");
  const level = gridLevel(input.level);
  const chosenCenter = readCenterInput(input.center);
  if (!shape || !keyword || !level || chosenCenter === "invalid") return { ok: false, codigo: "invalido" };
  const pinCount = shapeCells(shape).length;

  const reference: GridReference = `grade:${target.id}:${key}`;
  const same = await deps.same(accountId, reference);
  if (same) return { ok: true, id: same.id, charged: 0, repeated: true };

  const stored = await deps.storedCenter(accountId, target.id);
  if (stored && chosenCenter && !withinReach(stored, chosenCenter)) return { ok: false, codigo: "center_too_far" };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  const cost = gridCost(level, pinCount);
  return chargedWork(
    {
      reference,
      book: () => deps.debitar(accountId, pinCount, reference, level),
      refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference, level),
    },
    ({ balance }): GridResult => ({ ok: false, codigo: "saldo", balance, request: cost }),
    async ({ charged }): Promise<GridResult> => {
      if (charged === 0 && cost > 0) {
        const other = await deps.same(accountId, reference);
        return other ? { ok: true, id: other.id, charged: 0, repeated: true } : { ok: false, codigo: "em_andamento" };
      }
      return fetchAndStore({ ...input, palavra: keyword, shape, level, reference, stored, chosenCenter, charged }, deps).catch(() => fail("api"));
    },
  );
}

async function fetchAndStore(
  e: GridInput & { palavra: string; shape: GridShape; level: GridLevel; reference: string; stored: ProfileCenter | null; chosenCenter: Center | null; charged: number },
  deps: GridDeps,
): Promise<GridResult> {
  const { accountId, alvo: target, palavra: keyword, shape, level, reference } = e;
  const size = shape.size;
  const depth = LEVEL_DEPTH[level];
  let cost = 0;
  const call = async (request: { endpoint: string; corpo: unknown }) => {
    try {
      const r = await deps.chamar(request);
      cost += r.costMicroUsd;
      return r;
    } catch {
      return { ok: false, corpo: null, costMicroUsd: 0, erro: "falha" } satisfies ApiResponse;
    }
  };

  let center = e.stored;
  if (!center) {
    const info = await call(readingRequest(target));
    if (!info.ok) return fail("api");
    if (!itemFromBody(info.corpo)) return fail("nao_achou");
    if (!sameProfile(target, info.corpo)) return fail("outro_perfil");
    center = infoCenter(info.corpo);
    if (!center) return fail("sem_local");
  }
  const profile: Identity = { name: target.name, placeId: target.placeId ?? center.placeId, cid: target.cid ?? center.cid };
  if (e.chosenCenter && !withinReach(center, e.chosenCenter)) return fail("center_too_far");
  const gridCenter = movedCenter(center, e.chosenCenter);

  const geometry = shapePoints(gridCenter ?? center, shape);
  const tasks = geometry.map((point) => pointTask(keyword, point, e.idioma, depth));
  const runQueue = async (pointIndexes: readonly number[]): Promise<QueuedTask[]> => {
    const bodies = pointIndexes.map((index) => tasks[index]);
    const arrived: TaskArrived = (position, result) => {
      const items = pointItems(result, depth);
      const point = geometry[pointIndexes[position]!];
      if (items && point) deps.pointArrived?.({ row: point.row, column: point.column, rank: profileRank(items, profile) });
    };
    try {
      const results = await deps.queue(bodies, level, arrived);
      cost += results.reduce((sum, r) => sum + r.costMicroUsd, 0);
      return results;
    } catch {
      return bodies.map(() => ({ ok: false, corpo: null, costMicroUsd: 0, erro: "queue failed" }));
    }
  };
  const first = await runQueue(tasks.map((_, index) => index));
  if (first.some((r) => r.erro === QUEUE_TIMEOUT || r.erro === PROVIDER_DOWN)) return fail("api");
  const readItems = first.map((result) => pointItems(result, depth));
  const missing = readItems.flatMap((items, i) => (items === null ? [i] : []));
  if (missing.length === tasks.length) return fail("api");
  if (missing.length) {
    const retried = await runQueue(missing);
    missing.forEach((pointIndex, i) => {
      readItems[pointIndex] = pointItems(retried[i], depth);
    });
  }
  if (readItems.some((items) => items === null)) return fail("api");

  const withItems = geometry.map((point, i) => ({ ...point, items: readItems[i]! }));
  const points: GridPoint[] = withItems.map((p) => ({ latitude: p.latitude, longitude: p.longitude, row: p.row, column: p.column, rank: profileRank(p.items, profile) }));
  try {
    const stored = await deps.gravar({
      accountId,
      profileId: target.id,
      reference,
      keyword,
      size,
      level,
      pins: shape.pins,
      spacing: shape.spacing,
      center: { ...center, placeId: profile.placeId, cid: profile.cid },
      gridCenter,
      points,
      competitors: aggregateCompetitors(withItems, size, profile, competitorsLimit(level)),
      credits: e.charged,
      costMicroUsd: cost,
      readAt: deps.agora(),
    });
    return { ok: true, id: stored.id, charged: e.charged, repeated: false };
  } catch {
    const other = await deps.same(accountId, reference);
    if (other) return { ok: true, id: other.id, charged: 0, repeated: true };
    return fail("api");
  }
}
