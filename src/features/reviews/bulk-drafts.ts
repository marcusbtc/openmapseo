import "server-only";

import { chargedWork } from "@/features/gbp/charged-work";
import { creditCharge } from "@/features/gbp/credit-charge";
import { quote } from "@/features/gbp/prices";
import { textAi } from "@/platform/ai/saved";
import { askAi, type AiAnswer, type AiConfig, type AiRequest } from "@/platform/ai/text";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/platform/db/db";
import { originalReviewText } from "@/platform/google-business/review-text";

import { cleanDraft, draftPrompt, DRAFT_MAX_TOKENS } from "./ai-draft";
import { takeOver } from "./auto-reply/auto-reply-rows";
import { locationsOf, type InboxProfile } from "./inbox/inbox";
import { CLAIM_MS, releaseStale } from "./inbox/inbox-store";
import { BULK_DRAFT_MAX } from "./limits";
import { draftText, type Stars } from "./machine";

export { BULK_DRAFT_MAX };

export const BULK_DRAFT_ITEM = "rascunhoIaNossa" as const;
const PARALLEL = 4;

export type DraftDeps = {
  config: AiConfig | null;
  ask: (config: AiConfig, request: AiRequest) => Promise<AiAnswer>;
  now: () => Date;
};

export const realDraftDeps = async (): Promise<DraftDeps> => ({ config: await textAi(), ask: (config, request) => askAi(config, request), now: () => new Date() });

export function bulkDraftPrice(): number {
  return quote(BULK_DRAFT_ITEM);
}

export function bulkDraftCost(count: number, aiOn: boolean): number {
  return aiOn && count > 0 ? quote(BULK_DRAFT_ITEM, count) : 0;
}

export type DraftItemResult = { id: string; status: "drafted" | "skipped" | "failed"; text: string | null; charged: number; code: string | null };

export type BulkDraftResult = { ok: true; results: DraftItemResult[]; drafted: number; failed: number; skipped: number; charged: number; refunded: number } | { ok: false; codigo: "vazio" | "muitos" | "confirmar" };

async function inPool<T, R>(items: readonly T[], size: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index]!);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return results;
}

function starsOf(value: number): Stars {
  return value <= 1 ? 1 : value >= 5 ? 5 : (value as Stars);
}

export type DraftRow = { id: string; reviewName: string; location: string; author: string; stars: number; text: string };

type RowWhere = Prisma.ProfileReviewWhereInput;

export async function claimDraft(accountId: string, id: string, now: Date, where: RowWhere = {}): Promise<boolean> {
  const done = await db.profileReview.updateMany({
    where: { id, accountId, state: "none", googleReply: null, ...where },
    data: { state: "drafting", claimedUntil: new Date(now.getTime() + CLAIM_MS), errorCode: null, errorText: null },
  });
  return done.count === 1;
}

export async function releaseDraft(id: string): Promise<void> {
  await db.profileReview.updateMany({ where: { id, state: "drafting" }, data: { state: "none", claimedUntil: null } });
}

export async function settleDraft(id: string, text: string, charged: number, where: RowWhere = {}): Promise<boolean> {
  const done = await db.profileReview.updateMany({ where: { id, state: "drafting", ...where }, data: { state: "awaiting", draft: text, draftCredits: charged, claimedUntil: null } });
  return done.count === 1;
}

export async function askForReply(config: AiConfig, row: DraftRow, business: string, language: string, ask: DraftDeps["ask"]): Promise<string | null> {
  const prompt = draftPrompt({ business, author: row.author, stars: starsOf(row.stars), text: originalReviewText(row.text), language });
  try {
    const answer = await ask(config, { ...prompt, maxTokens: DRAFT_MAX_TOKENS });
    return answer.ok ? answer.text : null;
  } catch {
    return null;
  }
}

async function draftOne(accountId: string, row: DraftRow, business: string, language: string, key: string, deps: DraftDeps): Promise<DraftItemResult & { refunded: number }> {
  const base = { id: row.reviewName, text: null, charged: 0, refunded: 0 };
  if (!(await claimDraft(accountId, row.id, deps.now()))) return { ...base, status: "skipped", code: "fase" };
  const { config } = deps;
  if (!config) {
    const text = draftText({ autor: row.author, estrelas: starsOf(row.stars) }, language);
    if (!(await settleDraft(row.id, text, 0))) return { ...base, status: "skipped", code: "fase" };
    return { ...base, status: "drafted", text, code: null };
  }
  const done = await chargedWork(
    creditCharge({ accountId, item: BULK_DRAFT_ITEM, reference: `review-bulk:${key.slice(0, 64)}:${row.id}`, source: "real" }),
    ({ code }) => (code === "repeat" ? ({ ok: false, status: "skipped", code: "repetida", refunded: 0 } as const) : ({ ok: false, status: "failed", code: "saldo", refunded: 0 } as const)),
    async ({ charged }) => {
      const answer = await askForReply(config, row, business, language, deps.ask);
      const text = answer ? cleanDraft(answer) : null;
      const stored = text !== null && (await settleDraft(row.id, text, charged).catch(() => false));
      return stored ? ({ ok: true, text, charged } as const) : ({ ok: false, status: "failed", code: "ia", refunded: charged } as const);
    },
  );
  if (done.ok) return { ...base, status: "drafted", text: done.text, charged: done.charged, code: null };
  await releaseDraft(row.id);
  return { ...base, status: done.status, code: done.code, refunded: done.refunded };
}

export type BulkDraftRequest = { names: readonly string[]; language: string; expectedCredits?: number | null };

export async function draftMany(accountId: string, profiles: readonly InboxProfile[], request: BulkDraftRequest, key: string, given?: DraftDeps): Promise<BulkDraftResult> {
  const names = [...new Set(request.names.filter((name) => typeof name === "string" && name.length > 0 && name.length <= 300))];
  if (!names.length) return { ok: false, codigo: "vazio" };
  if (names.length > BULK_DRAFT_MAX) return { ok: false, codigo: "muitos" };
  const deps = given ?? (await realDraftDeps());
  if (typeof request.expectedCredits === "number" && request.expectedCredits !== bulkDraftCost(names.length, Boolean(deps.config))) return { ok: false, codigo: "confirmar" };
  await releaseStale(accountId, deps.now());
  const chosen = { reviewName: { in: names }, location: { in: locationsOf(profiles, { profileId: null }) } };
  await takeOver(accountId, { ...chosen, state: "none" }, deps.now());
  const rows = await db.profileReview.findMany({
    where: { accountId, ...chosen },
    select: { id: true, reviewName: true, location: true, author: true, stars: true, text: true },
  });
  const byName = new Map(rows.map((row) => [row.reviewName, row]));
  const businessOf = (location: string) => profiles.find((profile) => profile.location === location)?.name ?? "";
  const results = await inPool(names, PARALLEL, async (name): Promise<DraftItemResult & { refunded: number }> => {
    const row = byName.get(name);
    if (!row) return { id: name, status: "skipped", text: null, charged: 0, code: "nao_encontrada", refunded: 0 };
    return draftOne(accountId, row, businessOf(row.location), request.language, key, deps);
  });
  return {
    ok: true,
    results: results.map(({ refunded: _refunded, ...item }) => item),
    drafted: results.filter((item) => item.status === "drafted").length,
    failed: results.filter((item) => item.status === "failed").length,
    skipped: results.filter((item) => item.status === "skipped").length,
    charged: results.reduce((sum, item) => sum + item.charged, 0),
    refunded: results.reduce((sum, item) => sum + item.refunded, 0),
  };
}
