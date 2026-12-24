import "server-only";

import { randomBytes } from "node:crypto";

import { quote } from "@/features/gbp/prices";
import { spendCredits } from "@/features/gbp/record";
import { readOffers } from "@/features/offers/store";
import { refundDraft } from "@/features/reviews/draft-charge";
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
import { chargeImages, defaultImagePrompt, imageFacts, makeImage, POST_IMAGE_ITEM, realImageDeps, refundImages, type ImageDeps } from "../images/ai-image";
import { saveToLibrary } from "../images/image-library";
import { checkImagePrompt } from "../images/image-prompt";
import { referenceImages } from "../images/image-sources";
import { apply, type Agenda, type Post, type PostKind } from "../model";
import { postHomes } from "../post-business";
import { agendaOfBusiness } from "../post-scope";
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

export type DraftOutcome = { ok: true; draft: AiPost; charged: number } | { ok: false; erro: AiFailure };

export type DraftRequest = { topic: string; kind: PostKind; language: WritingLanguage; tone: Tone; day?: string };

export async function businessFacts(accountId: string, profileId: string | null): Promise<BusinessFacts> {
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

async function charge(accountId: string, quantity: number, reference: string): Promise<{ ok: true; charged: number } | { ok: false; erro: "saldo" | "repeat" }> {
  const spent = await spendCredits(accountId, AI_DRAFT_ITEM, quantity, reference, { source: "real" });
  if (!spent.ok) return { ok: false, erro: "saldo" };
  if (spent.charged === 0 && quote(AI_DRAFT_ITEM, quantity) > 0) return { ok: false, erro: "repeat" };
  return { ok: true, charged: spent.charged };
}

async function writeOne(deps: AiDeps & { config: AiConfig }, facts: BusinessFacts, request: DraftRequest & { angle?: string }): Promise<{ ok: true; post: AiPost } | { ok: false; erro: "refused" | "ia" }> {
  const prompt = postPrompt({ facts, topic: request.topic, kind: request.kind, language: request.language, tone: request.tone, day: request.day, angle: request.angle });
  const answer = await deps.ask(deps.config, { ...prompt, maxTokens: POST_DRAFT_MAX_TOKENS });
  if (!answer.ok) return { ok: false, erro: "ia" };
  const reading = readAiPost(answer.text, facts, request.kind);
  if (!reading.ok) return { ok: false, erro: reading.erro === "refused" ? "refused" : "ia" };
  return { ok: true, post: reading.post };
}

export async function writePostDraft(accountId: string, profileId: string | null, request: DraftRequest, key: string, given?: AiDeps): Promise<DraftOutcome> {
  const topic = checkTopic(request.topic);
  if (!topic.ok) return { ok: false, erro: topic.erro };
  const deps = given ?? (await realAiDeps());
  const config = deps.config;
  if (!config) return { ok: false, erro: "off" };
  const facts = await businessFacts(accountId, profileId);
  const reference = `post-draft:${key.slice(0, 80)}`;
  const paid = await charge(accountId, 1, reference);
  if (!paid.ok) return paid;
  const written = await writeOne({ ...deps, config }, facts, { ...request, topic: topic.topic });
  if (!written.ok) {
    await refundDraft(accountId, paid.charged, reference);
    return { ok: false, erro: written.erro };
  }
  return { ok: true, draft: written.post, charged: paid.charged };
}

export type MonthRequest = { count: number; weekdays: number[]; topic: string; language: WritingLanguage; tone: Tone; kind?: PostKind; start?: string; timeZone: string; withImage?: boolean; unassigned?: boolean };

export type MonthOutcome = { ok: true; created: Post[]; charged: number; failed: number; imagesFailed: number } | { ok: false; erro: AiFailure };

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

function addDrafts(agenda: Agenda, drafts: Array<{ day: string; kind: PostKind; post: AiPost }>, profileId: string | null): { agenda: Agenda; created: string[] } | null {
  let current = agenda;
  const created: string[] = [];
  for (const draft of drafts) {
    const id = newPostId();
    const result = apply(current, { tipo: "criar", id, postType: draft.kind, titulo: draft.post.titulo, texto: draft.post.texto, dia: draft.day, cta: draft.post.cta, ...(profileId ? { profileId } : {}) });
    if (!result.ok) return null;
    current = result.agenda;
    created.push(id);
  }
  return { agenda: current, created };
}

async function addImages(accountId: string, profileId: string | null, posts: Post[], language: WritingLanguage, deps: ImageDeps & { config: NonNullable<ImageDeps["config"]> }): Promise<Agenda | null> {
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
  return changeAccountScheduleWith(accountId, (current: Agenda) => {
    let next = current;
    for (const image of images) {
      const result = apply(next, { tipo: "editar", id: image.id, imageUrl: image.url });
      if (result.ok) next = result.agenda;
    }
    return next;
  });
}

function imageCount(agenda: Agenda | null, ids: readonly string[]): number {
  return agenda ? agenda.posts.filter((post) => ids.includes(post.id) && post.imageUrl).length : 0;
}

export async function fillMonth(accountId: string, profileId: string | null, request: MonthRequest, key: string, givenAi?: AiDeps, givenImages?: ImageDeps): Promise<MonthOutcome> {
  const topic = checkTopic(request.topic, true);
  if (!topic.ok) return { ok: false, erro: topic.erro };
  const [deps, imageDeps] = await Promise.all([givenAi ?? realAiDeps(), givenImages ?? realImageDeps()]);
  const config = deps.config;
  if (!config) return { ok: false, erro: "off" };
  const imageConfig = request.withImage ? imageDeps.config : null;
  if (request.withImage && !imageConfig) return { ok: false, erro: "imagesOff" };
  const count = Math.max(1, Math.min(FILL_MONTH_MAX, Math.trunc(request.count)));
  const reading = await readAccountSchedule(accountId);
  if (!reading.ok) return { ok: false, erro: "calendar" };
  const start = request.start ?? addDays(todayIn(request.timeZone), 1);
  const planned = request.unassigned ? reading.agenda : agendaOfBusiness(reading.agenda, profileId, await postHomes(accountId));
  const taken = new Set(planned.posts.map((post) => post.dia));
  const days = fillDays(start, request.weekdays, count, taken);
  if (!days.length) return { ok: false, erro: "days" };
  const facts = await businessFacts(accountId, profileId);
  const reference = `post-month:${key.slice(0, 80)}`;
  const imageReference = `post-month-image:${key.slice(0, 80)}`;
  const paid = await charge(accountId, days.length, reference);
  if (!paid.ok) return paid;
  let imagesPaid = 0;
  if (imageConfig) {
    const images = await chargeImages(accountId, days.length, imageReference);
    if (!images.ok) {
      await refundDraft(accountId, paid.charged, reference);
      return images;
    }
    imagesPaid = images.charged;
  }
  const kind = request.kind ?? "novidade";
  const written = await inPool(days, PARALLEL, (day, index) =>
    writeOne({ ...deps, config }, facts, { topic: topic.topic, kind, language: request.language, tone: request.tone, day, angle: angleFor(index, facts) }),
  );
  const drafts = written.flatMap((result, index) => (result.ok ? [{ day: days[index], kind, post: result.post }] : []));
  const refusedAll = drafts.length === 0 && written.every((result) => !result.ok && result.erro === "refused");
  let createdIds: string[] = [];
  let stored: Agenda | null = null;
  if (drafts.length) {
    const changed = await changeAccountScheduleWith(accountId, (current: Agenda) => {
      const next = addDrafts(current, drafts, request.unassigned ? null : profileId);
      if (!next) return null;
      createdIds = next.created;
      return next.agenda;
    });
    stored = changed;
  }
  const keptCount = stored ? createdIds.length : 0;
  const owed = paid.charged - (keptCount ? quote(AI_DRAFT_ITEM, keptCount) : 0);
  if (owed > 0) await refundDraft(accountId, Math.min(owed, paid.charged), reference);
  let imagesMade = 0;
  if (imageConfig && stored && keptCount) {
    const withImages = await addImages(accountId, profileId, stored.posts.filter((post) => createdIds.includes(post.id)), request.language, { ...imageDeps, config: imageConfig });
    if (withImages) stored = withImages;
    imagesMade = imageCount(withImages, createdIds);
  }
  const imagesOwed = imagesPaid - (imagesMade ? quote(POST_IMAGE_ITEM, imagesMade) : 0);
  if (imagesOwed > 0) await refundImages(accountId, Math.min(imagesOwed, imagesPaid), imageReference);
  if (!keptCount) return { ok: false, erro: drafts.length ? "calendar" : refusedAll ? "refused" : "ia" };
  const created = stored!.posts.filter((post) => createdIds.includes(post.id));
  const charged = paid.charged - Math.max(0, owed) + imagesPaid - Math.max(0, imagesOwed);
  return { ok: true, created, charged, failed: days.length - keptCount, imagesFailed: imageConfig ? keptCount - imagesMade : 0 };
}
