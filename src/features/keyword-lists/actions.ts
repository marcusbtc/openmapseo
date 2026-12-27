"use server";

import { revalidatePath } from "next/cache";
import { getLocale } from "next-intl/server";

import { scopedBusiness } from "@/features/businesses/scoped-business";
import { can, sees } from "@/platform/auth/roles";
import { currentScope, type Scope } from "@/features/team/scope";

import { ITEMS_MAX, mergeItems, parseKeywordPaste, readCpc, readVolume, type KeywordItem } from "./model";
import { addListVolumes, clusterListWithAi, createKeywordList, deleteKeywordList, updateKeywordList } from "./store";

export type ListAnswer = { ok: true; id: string; added: number; skipped: number; charged?: number } | { ok: false; code: string };

const PATH = "/app/keyword-lists";

async function writer(): Promise<Scope | null> {
  const scope = await currentScope();
  return scope && can(scope.role, "escrever") ? scope : null;
}

function itemsOf(raw: unknown): KeywordItem[] {
  if (!Array.isArray(raw)) return [];
  const rows = raw.slice(0, ITEMS_MAX).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const r = row as Record<string, unknown>;
    return typeof r.keyword === "string" ? [{ keyword: r.keyword, volume: readVolume(r.volume ?? null), cpc: readCpc(r.cpc ?? null) }] : [];
  });
  return mergeItems([], rows).items;
}

function incoming(input: { paste?: unknown; items?: unknown }): KeywordItem[] {
  const pasted = typeof input.paste === "string" ? parseKeywordPaste(input.paste) : [];
  return mergeItems(itemsOf(input.items), pasted, Number.MAX_SAFE_INTEGER).items;
}

function profileOf(scope: Scope, raw: unknown): string | null | false {
  if (raw === null || raw === undefined || raw === "") return null;
  return typeof raw === "string" && sees(scope.profiles, raw) ? raw : false;
}

export async function createKeywordListAction(input: { name: string; profileId?: string | null; country?: string | null; paste?: string; items?: KeywordItem[] }): Promise<ListAnswer> {
  const scope = await writer();
  if (!scope) return { ok: false, code: "role" };
  const profileId = profileOf(scope, input?.profileId);
  if (profileId === false) return { ok: false, code: "no_profile" };
  const done = await createKeywordList(scope.accountId, profileId, { name: input?.name, profileId, country: typeof input?.country === "string" ? input.country : null, items: incoming(input ?? {}) });
  if (!done.ok) return { ok: false, code: done.code };
  revalidatePath(PATH);
  return { ok: true, id: done.list.id, added: done.added, skipped: done.skipped };
}

export async function updateKeywordListAction(id: string, change: { name?: string; profileId?: string | null; paste?: string; items?: KeywordItem[]; remove?: string[] }): Promise<ListAnswer> {
  const scope = await writer();
  if (!scope) return { ok: false, code: "role" };
  const profileId = change?.profileId === undefined ? undefined : profileOf(scope, change.profileId);
  if (profileId === false) return { ok: false, code: "no_profile" };
  const remove = Array.isArray(change?.remove) ? change.remove.filter((k): k is string => typeof k === "string").slice(0, ITEMS_MAX) : [];
  const done = await updateKeywordList(scope.accountId, String(id), profileId ?? null, { name: change?.name, profileId, add: incoming(change ?? {}), remove }, scope.profiles);
  if (!done.ok) return { ok: false, code: done.code };
  revalidatePath(PATH);
  return { ok: true, id: done.list.id, added: done.added, skipped: done.skipped };
}

export async function deleteKeywordListAction(id: string): Promise<ListAnswer> {
  const scope = await writer();
  if (!scope) return { ok: false, code: "role" };
  if (!(await deleteKeywordList(scope.accountId, String(id), scope.profiles))) return { ok: false, code: "not_found" };
  revalidatePath(PATH);
  return { ok: true, id: String(id), added: 0, skipped: 0 };
}

async function openBusiness(scope: Scope, raw: unknown): Promise<string | null | false> {
  if (raw === null) return null;
  return (await scopedBusiness(scope, raw))?.id ?? false;
}

const key = (raw: unknown) => (typeof raw === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(raw) ? raw : crypto.randomUUID());

export async function clusterKeywordListAction(id: string, businessId: string | null, idempotencyKey: string): Promise<ListAnswer> {
  const scope = await writer();
  if (!scope) return { ok: false, code: "role" };
  const business = await openBusiness(scope, businessId);
  if (business === false) return { ok: false, code: "no_profile" };
  const done = await clusterListWithAi(scope.accountId, String(id), business, await getLocale(), key(idempotencyKey), scope.profiles);
  if (!done.ok) return { ok: false, code: done.error };
  revalidatePath(PATH);
  return { ok: true, id: done.list.id, added: 0, skipped: 0, charged: done.charged };
}

export async function keywordListVolumeAction(id: string, businessId: string | null, idempotencyKey: string): Promise<ListAnswer> {
  const scope = await writer();
  if (!scope) return { ok: false, code: "role" };
  const business = await openBusiness(scope, businessId);
  if (business === false) return { ok: false, code: "no_profile" };
  const done = await addListVolumes(scope.accountId, String(id), business, key(idempotencyKey), scope.profiles);
  if (!done.ok) return { ok: false, code: done.code === "limit" ? "volume_limit" : done.code };
  revalidatePath(PATH);
  return { ok: true, id: done.list.id, added: 0, skipped: 0, charged: done.charged };
}
