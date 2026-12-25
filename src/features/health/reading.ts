import { chargedWork } from "@/features/gbp/charged-work";
import { BUSINESS_INFO_LIVE, BUSINESS_INFO_LOCATION, businessKeyword } from "@/platform/dataforseo/client";
import { taskFailed } from "@/platform/dataforseo/queue";

import { auditProfile, healthCredits, parseProfile, type PublicProfile } from "./health";

type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

const DAYS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;

export function itemFromBody(body: unknown): Obj | null {
  const task = obj(list(obj(body).tasks)[0]);
  const result = obj(list(task.result)[0]);
  const item = list(result.items)[0];
  return item && typeof item === "object" ? (item as Obj) : null;
}

function daysWithHours(item: Obj): number {
  const table = obj(obj(obj(item.work_time).work_hours).timetable);
  return DAYS.filter((day) => list(table[day]).length > 0).length;
}

function availableAttributes(item: Obj): string[] {
  const groups = obj(obj(item.attributes).available_attributes);
  const ids = Object.values(groups).flatMap((group) => list(group).filter((a): a is string => typeof a === "string" && a.trim().length > 0));
  return [...new Set(ids)];
}

function fullAddress(item: Obj): boolean {
  const info = obj(item.address_info);
  const street = str(info.address) ?? str(item.address);
  return Boolean(street && str(info.city));
}

function siteReal(item: Obj): string | null {
  const domain = str(item.domain);
  if (domain) return domain;
  const url = str(item.url);
  return url && !/google\.[a-z.]+\/maps|maps\.app\.goo\.gl|goo\.gl\/maps/i.test(url) ? url : null;
}

export function profileFromInfo(body: unknown): unknown | null {
  const item = itemFromBody(body);
  if (!item) return null;
  const placeId = str(item.place_id) ?? (str(item.cid) ? `cid:${str(item.cid)}` : null);
  const name = str(item.title);
  if (!placeId || !name) return null;
  const rating = obj(item.rating);
  const services = list(item.services).map((s) => str(obj(s).title)).filter((s): s is string => s !== null);
  return {
    placeId,
    name: name,
    claimed: typeof item.is_claimed === "boolean" ? item.is_claimed : null,
    primaryCategory: str(item.category),
    additionalCategories: list(item.additional_categories).filter((c): c is string => typeof c === "string"),
    description: str(item.description),
    phone: str(item.phone),
    site: siteReal(item),
    daysWithHours: daysWithHours(item),
    fullAddress: fullAddress(item),
    photoCount: typeof item.total_photos === "number" && item.total_photos > 0 ? Math.floor(item.total_photos) : 0,
    hasCover: Boolean(str(item.main_image)),
    googleRating: typeof rating.value === "number" ? rating.value : null,
    reviewCount: typeof rating.votes_count === "number" ? Math.max(0, Math.floor(rating.votes_count)) : 0,
    attributes: availableAttributes(item),
    services: services,
  };
}

export type ReadingTarget = { id: string; name: string; city: string | null; placeId: string | null; cid: string | null };

export function readingRequest(target: ReadingTarget): { endpoint: string; corpo: unknown } {
  const keyword = target.placeId ? `place_id:${target.placeId}` : target.cid ? `cid:${target.cid}` : businessKeyword(target.name, target.city);
  return {
    endpoint: BUSINESS_INFO_LIVE,
    corpo: [{ keyword, language_code: "pt", location_code: BUSINESS_INFO_LOCATION }],
  };
}

export function sameProfile(target: ReadingTarget, body: unknown): boolean {
  if (!target.placeId && !target.cid) return true;
  const item = itemFromBody(body);
  if (!item) return false;
  if (target.placeId && str(item.place_id)) return str(item.place_id) === target.placeId;
  if (target.cid && str(item.cid)) return str(item.cid) === target.cid;
  return true;
}

export const READING_TTL_MIN = 10;

export type StoredReading = {
  accountId: string;
  profileId: string;
  reference: string;
  score: number;
  missing: number;
  partial: number;
  profile: PublicProfile;
  credits: number;
  costMicroUsd: number;
  readAt: Date;
};

export type ReadingDeps = {
  now: () => Date;
  credentials: () => boolean;
  call: (request: { endpoint: string; corpo: unknown }) => Promise<{ ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null }>;
  recente: (accountId: string, profileId: string, reference: string, since: Date) => Promise<{ score: number } | null>;
  debit: (accountId: string, credits: number, reference: HealthReference) => Promise<{ ok: true; charged: number } | { ok: false; balance: number }>;
  refund: (accountId: string, credits: number, reference: string) => Promise<void>;
  save: (reading: StoredReading) => Promise<void>;
};

type HealthReference = `saude:${string}`;

export type ReadingResult =
  | { ok: true; score: number; charged: number; repeated: boolean }
  | { ok: false; codigo: "saldo"; saldo: number }
  | { ok: false; codigo: "sem_acesso" | "api" | "nao_achou" | "outro_perfil" | "invalido" };

export async function readNow(input: { accountId: string; target: ReadingTarget; key: string }, deps: ReadingDeps): Promise<ReadingResult> {
  const { accountId, target, key } = input;
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(key)) return { ok: false, codigo: "invalido" };
  const reference: HealthReference = `saude:${target.id}:${key}`;
  const now = deps.now();
  const since = new Date(now.getTime() - READING_TTL_MIN * 60_000);
  const recent = await deps.recente(accountId, target.id, reference, since);
  if (recent) return { ok: true, score: recent.score, charged: 0, repeated: true };
  if (!deps.credentials()) return { ok: false, codigo: "sem_acesso" };

  return chargedWork(
    { reference, book: () => deps.debit(accountId, healthCredits(), reference), refund: (credits, refundReference) => deps.refund(accountId, credits, refundReference) },
    ({ balance }): ReadingResult => ({ ok: false, codigo: "saldo", saldo: balance }),
    async ({ charged }): Promise<ReadingResult> => {
      try {
        const response = await deps.call(readingRequest(target));
        if (!response.ok || taskFailed(response.corpo)) return { ok: false, codigo: "api" };
        if (!itemFromBody(response.corpo)) return { ok: false, codigo: "nao_achou" };
        if (!sameProfile(target, response.corpo)) return { ok: false, codigo: "outro_perfil" };
        const read = parseProfile(profileFromInfo(response.corpo));
        if (!read.ok) return { ok: false, codigo: "invalido" };
        const audit = auditProfile(read.profile);
        await deps.save({
          accountId,
          profileId: target.id,
          reference,
          score: audit.nota,
          missing: audit.items.filter((i) => i.estado === "falta").length,
          partial: audit.items.filter((i) => i.estado === "parcial").length,
          profile: read.profile,
          credits: charged,
          costMicroUsd: response.costMicroUsd,
          readAt: now,
        });
        return { ok: true, score: audit.nota, charged, repeated: false };
      } catch {
        return { ok: false, codigo: "api" };
      }
    },
  );
}
