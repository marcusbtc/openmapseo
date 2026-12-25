"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";
import { getLocale, getTranslations } from "next-intl/server";

import { TranslatableError } from "@/platform/i18n/error";
import { TEXT_LIMIT, TITLE_LIMIT, type PostKind } from "@/features/posts/model";
import { fillMonth, writePostDraft, type AiFailure } from "@/features/posts/writing/ai-drafts";
import { generatePostImage, orderPrompt, type ImageFailure } from "@/features/posts/images/ai-image";
import { IMAGE_REFERENCES_MAX, IMAGE_SUBJECT_MAX, isImageRecipe, PHOTO_RECIPE } from "@/features/posts/images/image-recipes";
import { isTone, isWritingLanguage, TOPIC_MAX, FILL_MONTH_MAX, type AiPost } from "@/features/posts/ai-writer";
import { businessToWriteFor, googleOwner } from "@/features/posts/owner";
import { postReach } from "@/features/posts/post-business";
import { readAccountSchedule } from "@/features/posts/scheduling/schedule";
import { postVisible } from "@/features/posts/post-scope";
import { changeCalendar } from "@/features/posts/calendar/calendar-change";
import { businessForAction } from "@/features/businesses/scoped-business";
import { cancelSchedule, schedulePost } from "@/features/posts/scheduling/scheduler";
import { scheduleForProfiles, type MultiProblem } from "@/features/posts/scheduling/multi-profile";
import { currentScope, requirePermission } from "@/features/team/scope";
import { isTimeZone } from "@/features/posts/scheduling/time-zone";

const ROUTE = "/app/posts";

function actionError(error: unknown): "noAccess" | "plan" | "save" {
  if (error instanceof TranslatableError && error.ns === "servidor.acesso") {
    if (error.chave === "semConta") return "noAccess";
    if (error.chave === "plano") return "plan";
  }
  return "save";
}

function namedBusiness(change: unknown): unknown {
  return change && typeof change === "object" && "profileId" in change ? change.profileId : null;
}

function creates(change: unknown): boolean {
  return Boolean(change) && typeof change === "object" && (change as { tipo?: unknown }).tipo === "criar";
}

export async function changePostAction(change: unknown): Promise<{ error: string | null }> {
  const t = await getTranslations("app.calendario.err");
  try {
    const scope = await requirePermission("escrever");
    const business = namedBusiness(change);
    if (creates(change) || business !== null) await businessToWriteFor(business);
    const result = await changeCalendar(scope.accountId, change, await postReach(scope));
    if (!result.ok) return { error: result.error === "ilegivel" || result.error === "conta" ? t("save") : t(result.error, { max: result.error === "titulo" ? TITLE_LIMIT : TEXT_LIMIT }) };
    revalidatePath(ROUTE);
    return { error: null };
  } catch (error) {
    return { error: t(actionError(error)) };
  }
}

function kindOf(value: unknown): PostKind {
  return value === "oferta" || value === "evento" ? value : "novidade";
}

type AiInput = { profileId?: unknown; topic?: unknown; kind?: unknown; language?: unknown; tone?: unknown };

function aiFields(input: AiInput) {
  if (!isWritingLanguage(input.language) || !isTone(input.tone)) return null;
  return { topic: typeof input.topic === "string" ? input.topic : "", kind: kindOf(input.kind), language: input.language, tone: input.tone };
}

async function aiError(code: AiFailure | "input" | "noAccess"): Promise<string> {
  const t = await getTranslations("app.calendario.ai.err");
  return t(code, { max: TOPIC_MAX });
}

export async function writePostDraftAction(input: AiInput): Promise<{ ok: true; draft: AiPost; charged: number } | { ok: false; error: string }> {
  let writing: { accountId: string; profileId: string | null };
  try {
    writing = await businessToWriteFor(input.profileId);
  } catch {
    return { ok: false, error: await aiError("noAccess") };
  }
  const fields = aiFields(input);
  if (!fields) return { ok: false, error: await aiError("input") };
  const result = await writePostDraft(writing.accountId, writing.profileId, fields, randomUUID());
  if (!result.ok) return { ok: false, error: await aiError(result.error) };
  return result;
}

type MonthInput = AiInput & { count?: unknown; weekdays?: unknown; timeZone?: unknown; withImage?: unknown };

export async function fillMonthAction(input: MonthInput): Promise<{ ok: true; created: number; failed: number; imagesFailed: number; charged: number } | { ok: false; error: string }> {
  let writing: { accountId: string; profileId: string | null };
  try {
    writing = await businessToWriteFor(input.profileId);
  } catch {
    return { ok: false, error: await aiError("noAccess") };
  }
  const fields = aiFields(input);
  const count = typeof input.count === "number" && Number.isInteger(input.count) ? input.count : 0;
  const weekdays = Array.isArray(input.weekdays) ? input.weekdays.filter((day): day is number => typeof day === "number" && Number.isInteger(day) && day >= 0 && day <= 6) : [];
  if (!fields || count < 1 || count > FILL_MONTH_MAX || !weekdays.length) return { ok: false, error: await aiError("input") };
  const timeZone = isTimeZone(input.timeZone) ? input.timeZone : "UTC";
  const result = await fillMonth(writing.accountId, writing.profileId, { ...fields, count, weekdays, timeZone, withImage: input.withImage === true }, randomUUID());
  if (!result.ok) return { ok: false, error: await aiError(result.error) };
  revalidatePath(ROUTE);
  return { ok: true, created: result.created.length, failed: result.failed, imagesFailed: result.imagesFailed, charged: result.charged };
}

async function imageError(code: ImageFailure | "input" | "noAccess"): Promise<string> {
  const t = await getTranslations("app.calendario.aiImage.err");
  return t(code, { max: IMAGE_SUBJECT_MAX });
}

type ImageInput = { profileId?: unknown; subject?: unknown; language?: unknown; recipe?: unknown; references?: unknown; logo?: unknown };

function imageFields({ subject, language, recipe, references, logo }: ImageInput) {
  if (typeof subject !== "string" || !isWritingLanguage(language) || !isImageRecipe(recipe) || !Array.isArray(references)) return null;
  const urls = references.filter((url): url is string => typeof url === "string");
  return urls.length > IMAGE_REFERENCES_MAX ? null : { subject: subject.trim(), language, recipe, references: urls, logo: logo === true };
}

export async function generatePostImageAction(input: ImageInput): Promise<{ ok: true; url: string; charged: number } | { ok: false; error: string }> {
  let writing: { accountId: string; profileId: string | null };
  try {
    writing = await businessToWriteFor(input.profileId);
  } catch {
    return { ok: false, error: await imageError("noAccess") };
  }
  const fields = imageFields(input);
  if (!fields) return { ok: false, error: await imageError("input") };
  const { subject, language, recipe, references, logo } = fields;
  if ([...subject].length > IMAGE_SUBJECT_MAX) return { ok: false, error: await imageError("long") };
  if (recipe !== PHOTO_RECIPE && !(subject.match(/\p{L}{2,}/gu)?.length ?? 0)) return { ok: false, error: await imageError("short") };
  const prompt = await orderPrompt(writing.accountId, writing.profileId, language, recipe, subject);
  const result = await generatePostImage(writing.accountId, writing.profileId, { prompt, recipe, references, logo }, randomUUID());
  if (!result.ok) return { ok: false, error: await imageError(result.error) };
  return { ok: true, url: result.url, charged: result.charged };
}

async function postInScope(accountId: string, id: string): Promise<boolean> {
  const scope = await currentScope();
  if (!scope) return false;
  const reading = await readAccountSchedule(accountId);
  const post = reading.ok ? reading.schedule.posts.find((item) => item.id === id) : undefined;
  return !post || postVisible(post, await postReach(scope));
}

async function scheduleError(code: MultiProblem | "noAccess" | "save"): Promise<string> {
  const t = await getTranslations("app.calendario");
  const known = ["google", "passado", "longe", "ocupado", "publicado", "hora", "fuso", "fora", "noAccess", "perfil", "muitos"];
  if (known.includes(code)) return t(`schedule.err.${code}`);
  if (code === "reabrirAntes" || code === "titulo" || code === "texto" || code === "dia" || code === "cta") return t(`err.${code}`, { max: 0 });
  return t("schedule.err.save");
}

async function chosenBusiness(profileId: unknown): Promise<string | undefined | null> {
  if (profileId === undefined || profileId === null) return undefined;
  try {
    return (await businessForAction(profileId)).business.id;
  } catch {
    return null;
  }
}

export async function schedulePostAction(input: { id?: unknown; time?: unknown; timeZone?: unknown; day?: unknown; profileId?: unknown }): Promise<{ ok: true } | { ok: false; error: string }> {
  const owner = await googleOwner();
  if ("error" in owner) return { ok: false, error: await scheduleError("noAccess") };
  if (typeof input.id !== "string" || typeof input.time !== "string") return { ok: false, error: await scheduleError("save") };
  if (!(await postInScope(owner.accountId, input.id))) return { ok: false, error: await scheduleError("fora") };
  const profileId = await chosenBusiness(input.profileId);
  if (profileId === null) return { ok: false, error: await scheduleError("perfil") };
  try {
    const scope = await currentScope();
    const result = await schedulePost(owner.accountId, {
      id: input.id,
      time: input.time,
      timeZone: typeof input.timeZone === "string" ? input.timeZone : undefined,
      day: typeof input.day === "string" ? input.day : undefined,
      language: await getLocale(),
      profileId,
      allowed: scope?.profiles ?? null,
    });
    if (!result.ok) return { ok: false, error: await scheduleError(result.error) };
  } catch {
    return { ok: false, error: await scheduleError("save") };
  }
  revalidatePath(ROUTE);
  return { ok: true };
}

export async function cancelScheduleAction(id: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const owner = await googleOwner();
  if ("error" in owner) return { ok: false, error: await scheduleError("noAccess") };
  if (typeof id !== "string" || !(await postInScope(owner.accountId, id))) return { ok: false, error: await scheduleError("fora") };
  const result = await cancelSchedule(owner.accountId, id);
  if (!result.ok) return { ok: false, error: await scheduleError(result.error) };
  revalidatePath(ROUTE);
  return { ok: true };
}

type TargetInput = { profileId?: unknown; title?: unknown; text?: unknown };

function targetsOf(raw: unknown): Array<{ profileId: string; title: string | null; text: string | null }> {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 50).flatMap((item: TargetInput) =>
    item && typeof item.profileId === "string" ? [{ profileId: item.profileId, title: typeof item.title === "string" ? item.title : null, text: typeof item.text === "string" ? item.text : null }] : [],
  );
}

export async function scheduleProfilesAction(input: { id?: unknown; time?: unknown; timeZone?: unknown; day?: unknown; targets?: unknown }): Promise<{ ok: true; count: number; failures: Array<{ profileId: string; reason: string }> } | { ok: false; error: string }> {
  const owner = await googleOwner();
  if ("error" in owner) return { ok: false, error: await scheduleError("noAccess") };
  if (typeof input.id !== "string" || typeof input.time !== "string") return { ok: false, error: await scheduleError("save") };
  if (!(await postInScope(owner.accountId, input.id))) return { ok: false, error: await scheduleError("fora") };
  try {
    const scope = await currentScope();
    const result = await scheduleForProfiles(owner.accountId, {
      id: input.id,
      time: input.time,
      timeZone: typeof input.timeZone === "string" ? input.timeZone : undefined,
      day: typeof input.day === "string" ? input.day : undefined,
      language: await getLocale(),
      targets: targetsOf(input.targets),
      allowed: scope?.profiles ?? null,
    });
    if (!result.ok) return { ok: false, error: await scheduleError(result.error) };
    const failures = await Promise.all(result.results.filter((item) => !item.ok).map(async (item) => ({ profileId: item.profileId, reason: await scheduleError(item.error ?? "save") })));
    revalidatePath(ROUTE);
    return { ok: true, count: result.results.filter((item) => item.ok).length, failures };
  } catch {
    return { ok: false, error: await scheduleError("save") };
  }
}
