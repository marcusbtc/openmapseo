import "server-only";

import { randomBytes } from "node:crypto";

import { chargedWork, type Paid } from "@/features/gbp/charged-work";
import { creditCharge } from "@/features/gbp/credit-charge";
import { quote } from "@/features/gbp/prices";
import { readOffers } from "@/features/offers/store";
import { textAi } from "@/platform/ai/saved";
import { askAi, type AiAnswer, type AiConfig, type AiRequest } from "@/platform/ai/text";
import { db } from "@/platform/db/db";

import {
  angleFor,
  checkTopic,
  fillDays,
  httpsWebsite,
  postPrompt,
  POST_DRAFT_MAX_TOKENS,
  readAiPost,
  FILL_MONTH_MAX,
  type AiPost,
  type BusinessFacts,
  type Tone,
  type TopicProblem,
  type WritingLanguage,
} from "../ai-writer";
import { canStoreImages, defaultImagePrompt, imageFacts, makeImage, notPaid, POST_IMAGE_ITEM, realImageDeps, type ImageDeps } from "../images/ai-image";
import { saveToLibrary } from "../images/image-library";
import { checkImagePrompt } from "../images/image-prompt";
import { referenceImages } from "../images/image-sources";
import { apply, type PostSchedule, type Post, type PostKind } from "../model";
import { postHomes } from "../post-business";
import { scheduleOfBusiness } from "../post-scope";
import { changeAccountScheduleWith, readAccountSchedule } from "../scheduling/schedule";
import { addDays, todayIn } from "../scheduling/time-zone";

export const AI_DRAFT_ITEM = "rascunhoIaNossa" as const;
const PARALLEL = 4;

export type AiDeps = {
  config: AiConfig | null;
  ask: (config: AiConfig, request: AiRequest) => Promise<AiAnswer>;
};

export const realAiDeps = async (): Promise<AiDeps> => ({ config: await textAi(), ask: (config, request) => askAi(config, request) });

export async function aiWritingOn(): Promise<boolean> {
  return (await textAi()) !== null;
}

export type AiFailure = TopicProblem | "refused" | "saldo" | "ia" | "off" | "repeat" | "days" | "calendar" | "imagesOff";

export type PaidDraft = { draft: AiPost; charged: number };
export type DraftOutcome = ({ ok: true } & PaidDraft) | { ok: false; error: AiFailure };

export type DraftRequest = { topic: string; kind: PostKind; language: WritingLanguage; tone: Tone; day?: string };

async function businessFacts(accountId: string, profileId: string | null): Promise<BusinessFacts> {
  const [profile, account, offers] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { name: true, category: true, city: true, site: true, phone: true } }) : null,
    db.account.findUnique({ where: { id: accountId }, select: { name: true } }),
    readOffers(accountId, profileId),
  ]);
  const listed = offers.ok ? [...offers.offers.services, ...offers.offers.products].map((item) => item.name) : [];
  return {
    name: profile?.name || account?.name || "the business",
    category: profile?.category ?? null,
    city: profile?.city ?? null,
    services: [...new Set(listed)].slice(0, 12),
    website: httpsWebsite(profile?.site),
    phone: Boolean(profile?.phone?.trim()),
  };
}

type WritingAi = AiDeps & { config: AiConfig };

async function writeOne(deps: WritingAi, facts: BusinessFacts, request: DraftRequest & { angle?: string }): Promise<{ ok: true; post: AiPost } | { ok: false; error: "refused" | "ia" }> {
  const prompt = postPrompt({ facts, topic: request.topic, kind: request.kind, language: request.language, tone: request.tone, day: request.day, angle: request.angle });
  const answer = await deps.ask(deps.config, { ...prompt, maxTokens: POST_DRAFT_MAX_TOKENS });
  if (!answer.ok) return { ok: false, error: "ia" };
  const reading = readAiPost(answer.text, facts, request.kind);
  if (!reading.ok) return { ok: false, error: reading.error === "refused" ? "refused" : "ia" };
  return { ok: true, post: reading.post };
}

export function writePostDraft(accountId: string, profileId: string | null, request: DraftRequest, key: string, given?: AiDeps): Promise<DraftOutcome> {
  return paidPostDraft(accountId, profileId, request, key, async (written) => ({ ok: true as const, ...written }), given);
}

export async function paidPostDraft<Outcome extends { ok: boolean }>(
  accountId: string,
  profileId: string | null,
  request: DraftRequest,
  key: string,
  deliver: (written: PaidDraft) => Promise<Outcome>,
  given?: AiDeps,
): Promise<Outcome | { ok: false; error: AiFailure }> {
  const topic = checkTopic(request.topic);
  if (!topic.ok) return { ok: false, error: topic.error };
  const deps = given ?? (await realAiDeps());
  const config = deps.config;
  if (!config) return { ok: false, error: "off" };
  const facts = await businessFacts(accountId, profileId);
  return chargedWork(creditCharge({ accountId, item: AI_DRAFT_ITEM, reference: `post-draft:${key.slice(0, 80)}`, source: "real" }), notPaid, async ({ charged }) => {
    const written = await writeOne({ ...deps, config }, facts, { ...request, topic: topic.topic });
    return written.ok ? deliver({ draft: written.post, charged }) : { ok: false as const, error: written.error };
  });
}

export type MonthRequest = { count: number; weekdays: number[]; topic: string; language: WritingLanguage; tone: Tone; kind?: PostKind; start?: string; timeZone: string; withImage?: boolean; unassigned?: boolean };

export type MonthOutcome = { ok: true; created: Post[]; charged: number; failed: number; imagesFailed: number } | { ok: false; error: AiFailure };

async function inPool<T, R>(items: readonly T[], size: number, run: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await run(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return results;
}

function newPostId(): string {
  return `ai-${randomBytes(6).toString("hex")}`;
}

function addDrafts(schedule: PostSchedule, drafts: Array<{ day: string; kind: PostKind; post: AiPost }>, profileId: string | null): { schedule: PostSchedule; created: string[] } | null {
  let current = schedule;
  const created: string[] = [];
  for (const draft of drafts) {
    const id = newPostId();
    const result = apply(current, { tipo: "criar", id, postType: draft.kind, titulo: draft.post.titulo, texto: draft.post.texto, dia: draft.day, cta: draft.post.cta, ...(profileId ? { profileId } : {}) });
    if (!result.ok) return null;
    current = result.schedule;
    created.push(id);
  }
  return { schedule: current, created };
}

type DrawingAi = ImageDeps & { config: NonNullable<ImageDeps["config"]> };

async function addImages(accountId: string, profileId: string | null, posts: Post[], language: WritingLanguage, deps: DrawingAi): Promise<PostSchedule | null> {
  const [facts, references] = await Promise.all([imageFacts(accountId, profileId), referenceImages(accountId, profileId, null)]);
  const made = await inPool(posts, PARALLEL, async (post) => {
    const checked = checkImagePrompt(await defaultImagePrompt(accountId, profileId, language, post, facts), facts.name);
    if (!checked.ok) return null;
    const image = await makeImage(deps, { prompt: checked.prompt, recipe: "auto", category: facts.category, references, logo: null });
    if (image.ok) await saveToLibrary(accountId, profileId, image.url, "auto").catch(() => undefined);
    return image.ok ? { id: post.id, url: image.url } : null;
  });
  const images = made.filter((item): item is { id: string; url: string } => item !== null);
  if (!images.length) return null;
  return changeAccountScheduleWith(accountId, (current: PostSchedule) => {
    let next = current;
    for (const image of images) {
      const result = apply(next, { tipo: "editar", id: image.id, imageUrl: image.url });
      if (result.ok) next = result.schedule;
    }
    return next;
  });
}

function imageCount(schedule: PostSchedule | null, ids: readonly string[]): number {
  return schedule ? schedule.posts.filter((post) => ids.includes(post.id) && post.imageUrl).length : 0;
}

const priceOf = (item: typeof AI_DRAFT_ITEM | typeof POST_IMAGE_ITEM, count: number) => (count ? quote(item, count) : 0);

export async function fillMonth(accountId: string, profileId: string | null, request: MonthRequest, key: string, givenAi?: AiDeps, givenImages?: ImageDeps): Promise<MonthOutcome> {
  const topic = checkTopic(request.topic, true);
  if (!topic.ok) return { ok: false, error: topic.error };
  const [deps, imageDeps] = await Promise.all([givenAi ?? realAiDeps(), givenImages ?? realImageDeps()]);
  const config = deps.config;
  if (!config) return { ok: false, error: "off" };
  const imageConfig = request.withImage ? imageDeps.config : null;
  if (request.withImage && !(imageConfig && (await canStoreImages(imageDeps)))) return { ok: false, error: "imagesOff" };
  const count = Math.max(1, Math.min(FILL_MONTH_MAX, Math.trunc(request.count)));
  const reading = await readAccountSchedule(accountId);
  if (!reading.ok) return { ok: false, error: "calendar" };
  const start = request.start ?? addDays(todayIn(request.timeZone), 1);
  const planned = request.unassigned ? reading.schedule : scheduleOfBusiness(reading.schedule, profileId, await postHomes(accountId));
  const taken = new Set(planned.posts.map((post) => post.dia));
  const days = fillDays(start, request.weekdays, count, taken);
  if (!days.length) return { ok: false, error: "days" };
  const order: MonthOrder = { accountId, profileId, request: { ...request, topic: topic.topic }, days, facts: await businessFacts(accountId, profileId), ai: { ...deps, config } };
  const monthOf = key.slice(0, 80);
  return chargedWork(creditCharge({ accountId, item: AI_DRAFT_ITEM, quantity: days.length, reference: `post-month:${monthOf}`, source: "real" }), notPaid, (drafts) => {
    if (!imageConfig) return writeMonth(order, drafts, null);
    const images = creditCharge({ accountId, item: POST_IMAGE_ITEM, quantity: days.length, reference: `post-month-image:${monthOf}`, source: "real" });
    return chargedWork(images, notPaid, (paid) => writeMonth(order, drafts, { paid, ai: { ...imageDeps, config: imageConfig } }));
  });
}

async function keepFor(paid: Paid, price: number): Promise<number> {
  return paid.charged - (await paid.giveBack(paid.charged - Math.min(paid.charged, price)));
}

type MonthOrder = { accountId: string; profileId: string | null; request: MonthRequest; days: string[]; facts: BusinessFacts; ai: WritingAi };

async function writeMonth({ accountId, profileId, request, days, facts, ai }: MonthOrder, drafts: Paid, images: { paid: Paid; ai: DrawingAi } | null): Promise<MonthOutcome> {
  const { topic, language, tone, kind = "novidade" } = request;
  const answers = await inPool(days, PARALLEL, (day, index) => writeOne(ai, facts, { topic, kind, language, tone, day, angle: angleFor(index, facts) }));
  const written = answers.flatMap((answer, index) => (answer.ok ? [{ day: days[index], kind, post: answer.post }] : []));
  if (!written.length) return { ok: false, error: answers.every((answer) => !answer.ok && answer.error === "refused") ? "refused" : "ia" };
  const draftsKept = await keepFor(drafts, priceOf(AI_DRAFT_ITEM, written.length));
  let createdIds: string[] = [];
  const stored = await changeAccountScheduleWith(accountId, (current: PostSchedule) => {
    const next = addDrafts(current, written, request.unassigned ? null : profileId);
    if (!next) return null;
    createdIds = next.created;
    return next.schedule;
  });
  if (!stored) return { ok: false, error: "calendar" };
  await drafts.settle();
  const createdIn = (schedule: PostSchedule) => schedule.posts.filter((post) => createdIds.includes(post.id));
  const failed = days.length - createdIds.length;
  if (!images) return { ok: true, created: createdIn(stored), charged: draftsKept, failed, imagesFailed: 0 };
  const illustrated = await addImages(accountId, profileId, createdIn(stored), language, images.ai);
  const imagesMade = imageCount(illustrated, createdIds);
  const imagesKept = await keepFor(images.paid, priceOf(POST_IMAGE_ITEM, imagesMade));
  return { ok: true, created: createdIn(illustrated ?? stored), charged: draftsKept + imagesKept, failed, imagesFailed: createdIds.length - imagesMade };
}
