import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";

import { mainBusinessId } from "@/features/businesses/main-id";
import type { CallFn } from "@/features/engines/flow";
import { chargedWork } from "@/features/gbp/charged-work";
import { repeatableCharge } from "@/features/gbp/credit-charge";
import { quote } from "@/features/gbp/prices";
import { refundCharge, resumeCharge } from "@/features/gbp/charges";
import { reviewsOf, type OwnsReview } from "@/features/reviews/review-scope";
import type { AiAnswer, AiRequest } from "@/platform/ai/text";
import { db } from "@/platform/db/db";
import { keepRunOpen } from "@/platform/hosted/paid-scope";

import {
  aggregateThemes,
  CHUNK,
  COMPETITOR_ANALYZED,
  COMPETITOR_ITEM,
  COMPETITOR_READ,
  OWN_ITEM,
  OWN_MAX_REVIEWS,
  parseThemeLines,
  readThemes,
  sentimentPrompt,
  sentimentUnits,
  type ReviewInput,
  type ThemeLine,
  type ThemeShare,
} from "./themes";

export type SentimentDeps = {
  now: () => Date;
  ask: (request: AiRequest) => Promise<AiAnswer>;
  call: CallFn;
  aiOn: boolean;
  readerOn: boolean;
};

type SentimentStatus = "running" | "reading" | "ready" | "failed";
export type SentimentView = { id: string; subject: "own" | "competitor"; placeId: string | null; name: string; status: SentimentStatus; reviewCount: number; themes: ThemeShare[]; credits: number; error: string | null; createdAt: string };
export type SentimentFailure = { ok: false; code: "confirm" | "balance" | "empty" | "off" | "failed" | "profile"; credits: number };
export type SentimentStart = { ok: true; analysis: SentimentView; charged: number } | SentimentFailure;
export type CompetitorTarget = { placeId: string; name: string; latitude: number | null; longitude: number | null };

const READ_POST = "business_data/google/reviews/task_post";
const READ_GET = "business_data/google/reviews/task_get/";
const READ_TIMEOUT_MS = 30 * 60_000;
const ANALYSIS_TIMEOUT_MS = 30 * 60_000;
const NO_RESULTS = 40102;
const WAITING = new Set([20100, 40601, 40602]);

type Row = NonNullable<Awaited<ReturnType<typeof db.reviewSentiment.findFirst>>>;

const statusOf = (value: string): SentimentStatus => (value === "reading" || value === "ready" || value === "failed" ? value : "running");

function viewOf(row: Row): SentimentView {
  return {
    id: row.id,
    subject: row.subject === "competitor" ? "competitor" : "own",
    placeId: row.placeId,
    name: row.name,
    status: statusOf(row.status),
    reviewCount: row.reviewCount,
    themes: readThemes(row.themesJson),
    credits: row.credits,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
  };
}

type NewAnalysis = {
  accountId: string;
  profileId: string;
  subject: SentimentView["subject"];
  placeId?: string;
  name: string;
  status: "running" | "reading";
  reference: `sentiment:${string}`;
  reviewCount?: number;
  credits: number;
  createdAt: Date;
};

const itemOf = (subject: string) => (subject === "competitor" ? COMPETITOR_ITEM : OWN_ITEM);

function paidAnalysis(units: number, analysis: NewAnalysis, work: (row: Row, charged: number) => Promise<SentimentStart>): Promise<SentimentStart> {
  const { accountId, subject, reference, credits } = analysis;
  return chargedWork(
    repeatableCharge({ accountId, item: itemOf(subject), quantity: units, reference, source: "real" }),
    (): SentimentStart => ({ ok: false, code: "balance", credits }),
    async ({ charged }): Promise<SentimentStart> => {
      let row: Row;
      try {
        row = await db.reviewSentiment.create({ data: analysis });
      } catch (error) {
        const first = await existing(accountId, reference);
        if (!first) throw error;
        return { ok: true, analysis: viewOf(first), charged: 0 };
      }
      return work(row, charged);
    },
  );
}

async function finish(row: Row, data: { status: "ready"; reviewCount: number; themesJson: string } | { status: "failed"; error: string; credits: 0 }): Promise<Row> {
  await db.reviewSentiment.updateMany({ where: { id: row.id, status: { in: ["running", "reading"] } }, data });
  return db.reviewSentiment.findUniqueOrThrow({ where: { id: row.id } });
}

async function fail(row: Row, error: string): Promise<Row> {
  const ended = await finish(row, { status: "failed", error, credits: 0 });
  if (ended.status === "failed") await refundCharge(row.accountId, itemOf(row.subject), row.credits, `reembolso:${row.reference}`);
  return ended;
}

async function analyze(row: Row, reviews: readonly ReviewInput[], ask: SentimentDeps["ask"]): Promise<Row> {
  const themes = await classify(reviews, ask);
  if (!themes) return fail(row, "model");
  try {
    return await finish(row, { status: "ready", reviewCount: reviews.length, themesJson: JSON.stringify(themes) });
  } catch {
    return fail(row, "save");
  }
}

async function classify(reviews: readonly ReviewInput[], ask: SentimentDeps["ask"]): Promise<ThemeShare[] | null> {
  const lines: ThemeLine[] = [];
  for (let start = 0; start < reviews.length; start += CHUNK) {
    const chunk = reviews.slice(start, start + CHUNK);
    const answer = await ask({ ...sentimentPrompt(chunk), maxTokens: 200 + chunk.length * 24 }).catch(() => null);
    if (!answer?.ok) return null;
    const parsed = parseThemeLines(answer.text, chunk.length);
    if (!parsed) return null;
    lines.push(...parsed.map((line) => ({ ...line, index: line.index + start })));
  }
  return aggregateThemes(lines, reviews.length);
}

async function profileOf(accountId: string, profileId: string) {
  return db.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { id: true, name: true, googleLocation: true } });
}

async function savedScreenReviews(accountId: string, owns: OwnsReview): Promise<ReviewInput[]> {
  if (!/^[a-zA-Z0-9_-]{1,80}$/.test(accountId)) return [];
  try {
    const raw = record(JSON.parse(await readFile(path.join(process.cwd(), "dados", "avaliacoes", `${accountId}.json`), "utf8")));
    const items = Array.isArray(raw.avaliacoes) ? raw.avaliacoes.map(record) : [];
    return items
      .filter((item) => typeof item.texto === "string" && item.texto.trim() && owns(String(item.id)))
      .sort((a, b) => String(b.criadaEm ?? "").localeCompare(String(a.criadaEm ?? "")))
      .slice(0, OWN_MAX_REVIEWS)
      .map((item) => ({ stars: Number(item.estrelas) || 3, text: String(item.texto) }));
  } catch {
    return [];
  }
}

async function ownReviews(accountId: string, profile: { id: string; googleLocation: string | null } | null): Promise<ReviewInput[]> {
  if (!profile) return [];
  const rows = profile.googleLocation
    ? await db.profileReview.findMany({ where: { accountId, location: profile.googleLocation, text: { not: "" } }, orderBy: { reviewedAt: "desc" }, take: OWN_MAX_REVIEWS, select: { stars: true, text: true } })
    : [];
  const synced = rows.filter((row) => row.text.trim()).map((row) => ({ stars: row.stars, text: row.text }));
  if (synced.length || (await mainBusinessId(accountId)) !== profile.id) return synced;
  return savedScreenReviews(accountId, await reviewsOf(accountId, profile, false));
}

export async function ownQuote(accountId: string, profileId: string): Promise<{ reviews: number; units: number; credits: number }> {
  const profile = await profileOf(accountId, profileId);
  const reviews = (await ownReviews(accountId, profile)).length;
  const units = sentimentUnits(reviews);
  return { reviews, units, credits: units ? quote(OWN_ITEM, units) : 0 };
}

export function competitorQuote(): number {
  return quote(COMPETITOR_ITEM);
}

async function existing(accountId: string, reference: string): Promise<Row | null> {
  return db.reviewSentiment.findUnique({ where: { accountId_reference: { accountId, reference } } });
}

export async function runOwnSentiment(accountId: string, profileId: string, request: { confirmedCost: number; key: string }, deps: SentimentDeps): Promise<SentimentStart> {
  const reference = `sentiment:${request.key}` as const;
  const repeated = await existing(accountId, reference);
  if (repeated) return { ok: true, analysis: viewOf(repeated), charged: 0 };
  const profile = await profileOf(accountId, profileId);
  if (!profile) return { ok: false, code: "profile", credits: 0 };
  const reviews = await ownReviews(accountId, profile);
  const units = sentimentUnits(reviews.length);
  const credits = units ? quote(OWN_ITEM, units) : 0;
  if (!reviews.length) return { ok: false, code: "empty", credits };
  if (!deps.aiOn) return { ok: false, code: "off", credits };
  if (request.confirmedCost !== credits) return { ok: false, code: "confirm", credits };
  const analysis: NewAnalysis = { accountId, profileId, subject: "own", name: profile.name, status: "running", reference, reviewCount: reviews.length, credits, createdAt: deps.now() };
  return paidAnalysis(units, analysis, async (row, charged) => {
    const done = await analyze(row, reviews, deps.ask);
    return done.status === "ready" ? { ok: true, analysis: viewOf(done), charged } : { ok: false, code: "failed", credits };
  });
}

const record = (value: unknown): Record<string, unknown> => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
const firstTask = (body: unknown) => record((record(body).tasks as unknown[] | undefined)?.[0]);

export async function startCompetitorSentiment(accountId: string, profileId: string, target: CompetitorTarget, request: { confirmedCost: number; key: string }, deps: SentimentDeps): Promise<SentimentStart> {
  const reference = `sentiment:${request.key}` as const;
  const repeated = await existing(accountId, reference);
  if (repeated) return { ok: true, analysis: viewOf(repeated), charged: 0 };
  const credits = competitorQuote();
  if (!(await profileOf(accountId, profileId))) return { ok: false, code: "profile", credits };
  if (!deps.aiOn || !deps.readerOn) return { ok: false, code: "off", credits };
  if (request.confirmedCost !== credits) return { ok: false, code: "confirm", credits };
  const analysis: NewAnalysis = { accountId, profileId, subject: "competitor", placeId: target.placeId, name: target.name.slice(0, 200), status: "reading", reference, credits, createdAt: deps.now() };
  return paidAnalysis(1, analysis, async (row, charged) => {
    const location = target.latitude !== null && target.longitude !== null ? { location_coordinate: `${target.latitude.toFixed(7)},${target.longitude.toFixed(7)},200` } : {};
    const answer = await deps.call(READ_POST, [{ place_id: target.placeId, ...location, language_code: "en", depth: COMPETITOR_READ, sort_by: "newest" }]).catch(() => null);
    const task = firstTask(answer?.body);
    const accepted = answer?.ok && typeof task.id === "string" && WAITING.has(Number(task.status_code)) ? task.id : null;
    const reading = accepted && (await db.reviewSentiment.update({ where: { id: row.id }, data: { taskId: accepted } }).catch(() => null));
    if (!reading) return { ok: true, analysis: viewOf(await fail(row, "read")), charged: 0 };
    keepRunOpen(reference);
    return { ok: true, analysis: viewOf(reading), charged };
  });
}

function reviewTexts(result: unknown): ReviewInput[] {
  const items = record(result).items;
  if (!Array.isArray(items)) return [];
  return items
    .map(record)
    .flatMap((item) => {
      const text = typeof item.review_text === "string" ? item.review_text : typeof item.original_review_text === "string" ? item.original_review_text : "";
      const stars = Number(record(item.rating).value);
      return text.trim() ? [{ stars: Number.isFinite(stars) ? stars : 3, text }] : [];
    })
    .slice(0, COMPETITOR_ANALYZED);
}

export async function advanceSentiment(accountId: string, id: string, deps: SentimentDeps, allowed: readonly string[] | null = null): Promise<SentimentView | null> {
  const row = await db.reviewSentiment.findFirst({ where: { id, accountId, ...(allowed ? { profileId: { in: [...allowed] } } : {}) } });
  if (!row) return null;
  if (row.status !== "reading" && row.status !== "running") return viewOf(row);
  const limit = row.status === "reading" ? READ_TIMEOUT_MS : READ_TIMEOUT_MS + ANALYSIS_TIMEOUT_MS;
  if (deps.now().getTime() - row.createdAt.getTime() > limit) return viewOf(await fail(row, "timeout"));
  if (row.status === "running" || !row.taskId) return viewOf(row);
  const answer = await deps.call(`${READ_GET}${encodeURIComponent(row.taskId)}`).catch(() => null);
  const task = firstTask(answer?.body);
  const code = Number(task.status_code);
  if (answer?.ok && WAITING.has(code)) return viewOf(row);
  if (!answer?.ok || (code !== 20000 && code !== NO_RESULTS)) return viewOf(await fail(row, "read"));
  const claimed = await db.reviewSentiment.updateMany({ where: { id: row.id, status: "reading" }, data: { status: "running" } });
  if (!claimed.count) return viewOf((await db.reviewSentiment.findUniqueOrThrow({ where: { id: row.id } })));
  const reviews = code === NO_RESULTS ? [] : reviewTexts((task.result as unknown[] | undefined)?.[0]);
  if (!reviews.length) return viewOf(await fail(row, "empty"));
  return viewOf(await resumeCharge(accountId, row, () => analyze(row, reviews, deps.ask)));
}

export type LatestSentiments = { own: SentimentView | null; competitors: SentimentView[] };

export async function latestSentiments(accountId: string, profileId: string): Promise<LatestSentiments> {
  const rows = await db.reviewSentiment.findMany({ where: { accountId, profileId }, orderBy: { createdAt: "desc" }, take: 40 });
  const own = rows.find((row) => row.subject === "own" && row.status !== "failed") ?? rows.find((row) => row.subject === "own") ?? null;
  const seen = new Set<string>();
  const competitors = rows.filter((row) => {
    if (row.subject !== "competitor" || !row.placeId || seen.has(row.placeId)) return false;
    seen.add(row.placeId);
    return true;
  });
  return { own: own ? viewOf(own) : null, competitors: competitors.map(viewOf) };
}
