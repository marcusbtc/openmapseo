import "server-only";

import { chargedWork } from "@/features/gbp/charged-work";
import { creditCharge } from "@/features/gbp/credit-charge";
import { quote } from "@/features/gbp/prices";
import { profileCity } from "@/features/keyword-suggestions/store";
import { onlineMarket } from "@/features/keywords/online";
import { deliverKeywordVolumes, type VolumeResult } from "@/features/keywords/store";
import { AI_DRAFT_ITEM, realAiDeps, type AiDeps } from "@/features/posts/writing/ai-drafts";
import { db } from "@/platform/db/db";
import { lockAccount } from "@/platform/db/lock-account";

import { AI_CLUSTER_MAX_TOKENS, aiClusterUnits, clusterKeywords, clusterPrompt, INTENTS, readAiClusters, type Cluster, type Intent } from "./cluster";
import { itemsKey } from "./items-key";
import { LISTS_MAX, mergeItems, readListName, removeItems, storedItems, withVolumes, type KeywordItem } from "./model";

export type ListSummary = { id: string; name: string; profileId: string | null; country: string | null; count: number; withVolume: number; createdAt: Date; updatedAt: Date };

type AiClusters = { clusters: Cluster[]; language: string; builtAt: Date; credits: number };

export type ListDetail = ListSummary & { items: KeywordItem[]; aiClusters: AiClusters | null; city: string | null };

type Row = { id: string; name: string; profileId: string | null; country: string | null; itemsJson: string; clustersJson: string | null; createdAt: Date; updatedAt: Date };

const visible = (profiles: readonly string[] | null) => (profiles ? { OR: [{ profileId: null }, { profileId: { in: [...profiles] } }] } : {});

function summary(row: Row): ListSummary {
  const items = storedItems(row.itemsJson);
  return { id: row.id, name: row.name, profileId: row.profileId, country: row.country, count: items.length, withVolume: items.filter((i) => i.volume !== null).length, createdAt: row.createdAt, updatedAt: row.updatedAt };
}

function isIntent(value: unknown): value is Intent {
  return typeof value === "string" && (INTENTS as readonly string[]).includes(value);
}

function storedClusters(json: string | null, items: readonly KeywordItem[]): AiClusters | null {
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as { key?: unknown; language?: unknown; builtAt?: unknown; credits?: unknown; clusters?: unknown };
    if (raw.key !== itemsKey(items) || !Array.isArray(raw.clusters)) return null;
    const clusters = raw.clusters.flatMap((c: unknown) => {
      const r = c as Record<string, unknown>;
      if (!r || typeof r.name !== "string" || !isIntent(r.intent) || !Array.isArray(r.keywords)) return [];
      return [{ name: r.name, intent: r.intent, keywords: r.keywords.filter((k): k is string => typeof k === "string"), volume: typeof r.volume === "number" ? r.volume : 0 }];
    });
    return { clusters, language: typeof raw.language === "string" ? raw.language : "en", builtAt: new Date(String(raw.builtAt)), credits: typeof raw.credits === "number" ? raw.credits : 0 };
  } catch {
    return null;
  }
}

async function detail(accountId: string, row: Row, businessId: string | null): Promise<ListDetail> {
  const items = storedItems(row.itemsJson);
  return { ...summary(row), items, aiClusters: storedClusters(row.clustersJson, items), city: await profileCity(accountId, row.profileId ?? businessId) };
}

async function profileOk(accountId: string, profileId: string | null | undefined): Promise<boolean> {
  if (!profileId) return true;
  return (await db.googleProfile.count({ where: { id: profileId, accountId, active: true } })) > 0;
}

export async function listKeywordLists(accountId: string, profiles: readonly string[] | null = null): Promise<ListSummary[]> {
  const rows = await db.keywordList.findMany({ where: { accountId, ...visible(profiles) }, orderBy: { updatedAt: "desc" }, take: LISTS_MAX });
  return rows.map(summary);
}

export async function readKeywordList(accountId: string, id: string, businessId: string | null, profiles: readonly string[] | null = null): Promise<ListDetail | null> {
  const row = await db.keywordList.findFirst({ where: { id, accountId, ...visible(profiles) } });
  return row ? detail(accountId, row, businessId) : null;
}

export async function listBusiness(accountId: string, id: string, profiles: readonly string[] | null): Promise<string | null> {
  const row = await db.keywordList.findFirst({ where: { id, accountId, ...visible(profiles) }, select: { profileId: true } });
  return row?.profileId && (await profileOk(accountId, row.profileId)) ? row.profileId : null;
}

type ListFailure = "name" | "country" | "limit" | "no_profile" | "not_found";

export type ListChange = { ok: true; list: ListDetail; added: number; skipped: number } | { ok: false; code: ListFailure };

export async function createKeywordList(accountId: string, businessId: string | null, input: { name: unknown; profileId?: string | null; country?: string | null; items?: readonly KeywordItem[] }): Promise<ListChange> {
  const name = readListName(input.name);
  if (!name) return { ok: false, code: "name" };
  if (!(await profileOk(accountId, input.profileId))) return { ok: false, code: "no_profile" };
  if (input.country && !onlineMarket(input.country)) return { ok: false, code: "country" };
  if ((await db.keywordList.count({ where: { accountId } })) >= LISTS_MAX) return { ok: false, code: "limit" };
  const merged = mergeItems([], input.items ?? []);
  const row = await db.keywordList.create({ data: { accountId, name, profileId: input.profileId ?? null, country: input.country || null, itemsJson: JSON.stringify(merged.items) } });
  return { ok: true, list: await detail(accountId, row, businessId), added: merged.added, skipped: merged.skipped };
}

async function changeItems(accountId: string, id: string, change: (items: KeywordItem[]) => KeywordItem[], other: { name?: string; profileId?: string | null } = {}): Promise<Row | null> {
  return db.$transaction(async (tx) => {
    await lockAccount(tx, accountId);
    const row = await tx.keywordList.findFirst({ where: { id, accountId }, select: { itemsJson: true } });
    if (!row) return null;
    return tx.keywordList.update({ where: { id }, data: { ...other, itemsJson: JSON.stringify(change(storedItems(row.itemsJson))) } });
  });
}

export type ListUpdate = { name?: unknown; profileId?: string | null; add?: readonly KeywordItem[]; remove?: readonly string[] };

export async function updateKeywordList(accountId: string, id: string, businessId: string | null, change: ListUpdate, profiles: readonly string[] | null = null): Promise<ListChange> {
  const row = await db.keywordList.findFirst({ where: { id, accountId, ...visible(profiles) } });
  if (!row) return { ok: false, code: "not_found" };
  const name = change.name === undefined ? row.name : readListName(change.name);
  if (!name) return { ok: false, code: "name" };
  if (change.profileId !== undefined && !(await profileOk(accountId, change.profileId))) return { ok: false, code: "no_profile" };
  let counts = { added: 0, skipped: 0 };
  const merge = (items: KeywordItem[]) => {
    const merged = mergeItems(removeItems(items, change.remove ?? []), change.add ?? []);
    counts = { added: merged.added, skipped: merged.skipped };
    return merged.items;
  };
  const saved = await changeItems(accountId, row.id, merge, { name, ...(change.profileId !== undefined ? { profileId: change.profileId } : {}) });
  return saved ? { ok: true, list: await detail(accountId, saved, businessId), ...counts } : { ok: false, code: "not_found" };
}

export async function deleteKeywordList(accountId: string, id: string, profiles: readonly string[] | null = null): Promise<boolean> {
  const gone = await db.keywordList.deleteMany({ where: { id, accountId, ...visible(profiles) } });
  return gone.count > 0;
}

export function freeClusters(list: ListDetail): Cluster[] {
  return clusterKeywords(list.items, { city: list.city });
}

export function aiClusterCredits(count: number): number {
  return quote(AI_DRAFT_ITEM, aiClusterUnits(count));
}

export type AiClusterOutcome = { ok: true; list: ListDetail; clusters: Cluster[]; charged: number } | { ok: false; error: "not_found" | "empty" | "off" | "balance" | "repeat" | "ai" };

export async function clusterListWithAi(accountId: string, id: string, businessId: string | null, language: string, key: string, profiles: readonly string[] | null = null, given?: AiDeps): Promise<AiClusterOutcome> {
  const list = await readKeywordList(accountId, id, businessId, profiles);
  if (!list) return { ok: false, error: "not_found" };
  if (list.items.length < 2) return { ok: false, error: "empty" };
  if (list.aiClusters && list.aiClusters.language === language) return { ok: true, list, clusters: list.aiClusters.clusters, charged: 0 };
  const deps = given ?? (await realAiDeps());
  const config = deps.config;
  if (!config) return { ok: false, error: "off" };
  return chargedWork(
    creditCharge({ accountId, item: AI_DRAFT_ITEM, quantity: aiClusterUnits(list.items.length), reference: `keyword-clusters:${key.slice(0, 80)}`, source: "real" }),
    ({ code }) => ({ ok: false, error: code }),
    async ({ charged }) => {
      const answer = await deps.ask(config, { ...clusterPrompt(list.items, language), maxTokens: AI_CLUSTER_MAX_TOKENS });
      const clusters = answer.ok ? readAiClusters(answer.text, list.items, { city: list.city }) : null;
      if (!clusters) return { ok: false, error: "ai" };
      const builtAt = new Date();
      await db.keywordList.update({ where: { id: list.id }, data: { clustersJson: JSON.stringify({ key: itemsKey(list.items), language, builtAt: builtAt.toISOString(), credits: charged, clusters }) } });
      return { ok: true, list: { ...list, aiClusters: { clusters, language, builtAt, credits: charged } }, clusters, charged };
    },
  );
}

export type ListVolumeOutcome = { ok: true; list: ListDetail; charged: number; level: "city" | "country" } | Exclude<VolumeResult, { ok: true }> | { ok: false; code: "not_found" | "no_city" };

export async function addListVolumes(accountId: string, id: string, businessId: string | null, key: string, profiles: readonly string[] | null = null): Promise<ListVolumeOutcome> {
  const list = await readKeywordList(accountId, id, businessId, profiles);
  if (!list) return { ok: false, code: "not_found" };
  if (!list.items.length) return { ok: false, code: "empty" };
  const place = list.country ? { country: list.country } : await profileCity(accountId, list.profileId ?? businessId);
  if (!place) return { ok: false, code: "no_city" };
  return deliverKeywordVolumes(accountId, place, list.items.map((i) => i.keyword), key, async (read) => {
    const saved = await changeItems(accountId, list.id, (items) => withVolumes(items, read.rows));
    if (!saved) return { ok: false, code: "not_found" };
    return { ok: true, list: await detail(accountId, saved, businessId), charged: read.charged, level: read.level };
  });
}
