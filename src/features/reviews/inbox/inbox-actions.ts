"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { currentLanguage } from "@/platform/i18n/server";
import { businessForAction } from "@/features/businesses/scoped-business";
import { currentScope } from "@/features/team/scope";

import { turnOffAutoReply, turnOnAutoReply } from "../auto-reply/auto-reply";
import { saveAutoSync } from "../sync/auto-sync";
import { readFrequency } from "../sync/auto-sync-model";
import { approveMany } from "../bulk-publish";
import { BULK_DRAFT_MAX, draftMany } from "../bulk-drafts";
import { inboxAccess } from "./inbox-access";
import { discardDrafts, draftableNames, inboxProfiles } from "./inbox-store";
import { locationsOf, profileInInbox } from "./inbox";
import { syncInbox } from "./inbox-sync";

const INBOX = "/app/reviews/all";
const QUEUE = "/app/reviews/queue";
const MAIN = "/app/reviews";

function backTo(form: FormData, fallback: string): string {
  const back = String(form.get("back") ?? "");
  if (!back.startsWith(fallback) || back.startsWith("//") || back.includes("://")) return fallback;
  return back.slice(0, 400);
}

function withParams(path: string, params: Record<string, string | number>): string {
  const [base, query = ""] = path.split("?");
  const q = new URLSearchParams(query);
  for (const key of ["sync", "synced", "waiting", "drafted", "failed", "skipped", "charged", "refunded", "published", "queued", "discarded", "erro", "auto", "reply"]) q.delete(key);
  for (const [key, value] of Object.entries(params)) q.set(key, String(value));
  const text = q.toString();
  return text ? `${base}?${text}` : base!;
}

async function replier() {
  if (!(await currentScope())) redirect("/app");
  const access = await inboxAccess();
  if (!access) redirect("/app");
  return access;
}

async function queueProfiles(form: FormData) {
  return profileInInbox((await businessForAction(form.get("business"))).business);
}

function names(form: FormData): string[] {
  return form
    .getAll("id")
    .map((value) => String(value))
    .filter((value) => value.length > 0 && value.length <= 300);
}

export async function syncAllAction(form: FormData) {
  const access = await replier();
  const back = backTo(form, INBOX);
  if (!access.canReply) redirect(withParams(back, { erro: "dono" }));
  const done = await syncInbox(access.accountId, { allowed: access.allowed });
  revalidatePath(INBOX);
  if (!done.ok) redirect(withParams(back, { erro: done.codigo }));
  redirect(withParams(back, { sync: "1", synced: done.synced, waiting: done.locations.filter((item) => item.status !== "synced").length }));
}

export async function bulkDraftAction(form: FormData) {
  const access = await replier();
  const back = backTo(form, INBOX);
  if (!access.canReply) redirect(withParams(back, { erro: "dono" }));
  const profiles = await inboxProfiles(access.accountId, access.allowed);
  const mode = String(form.get("mode") ?? "");
  const profileId = String(form.get("profile") ?? "") || null;
  const chosen = mode === "unreplied45" ? await draftableNames(access.accountId, profiles, { profileId, minStars: 4 }, BULK_DRAFT_MAX) : names(form);
  const expected = Number(form.get("expected"));
  const key = String(form.get("key") ?? "").replace(/[^\w-]/g, "").slice(0, 64) || crypto.randomUUID();
  const done = await draftMany(access.accountId, profiles, { names: chosen, language: await currentLanguage(), expectedCredits: Number.isFinite(expected) ? expected : null }, key);
  revalidatePath(INBOX);
  revalidatePath(QUEUE);
  revalidatePath(MAIN);
  if (!done.ok) redirect(withParams(back, { erro: done.codigo }));
  redirect(withParams(back, { drafted: done.drafted, failed: done.failed, skipped: done.skipped, charged: done.charged, refunded: done.refunded }));
}

export async function approveSelectedAction(form: FormData) {
  const access = await replier();
  const back = backTo(form, QUEUE);
  if (!access.canReply) redirect(withParams(back, { erro: "dono" }));
  const profiles = await queueProfiles(form);
  const items = names(form).map((id) => {
    const text = form.get(`text:${id}`);
    return { id, text: typeof text === "string" ? text : null };
  });
  const done = await approveMany(access.accountId, profiles, items);
  revalidatePath(INBOX);
  revalidatePath(QUEUE);
  revalidatePath(MAIN);
  if (!done.ok) redirect(withParams(back, { erro: done.codigo }));
  redirect(withParams(back, { published: done.published, failed: done.failed, skipped: done.skipped, queued: done.queued }));
}

export async function discardSelectedAction(form: FormData) {
  const access = await replier();
  const back = backTo(form, QUEUE);
  if (!access.canReply) redirect(withParams(back, { erro: "dono" }));
  const profiles = await queueProfiles(form);
  const count = await discardDrafts(access.accountId, names(form), locationsOf(profiles, { profileId: null }));
  revalidatePath(QUEUE);
  revalidatePath(MAIN);
  redirect(withParams(back, { discarded: count }));
}

export async function saveAutoSyncAction(form: FormData) {
  const access = await replier();
  const back = backTo(form, INBOX);
  if (!access.canReply || access.allowed !== null) redirect(withParams(back, { erro: "dono" }));
  const frequency = readFrequency(form.get("frequency"));
  if (!frequency) redirect(withParams(back, { erro: "other" }));
  await saveAutoSync(access.accountId, frequency);
  revalidatePath(INBOX);
  redirect(withParams(back, { auto: "saved" }));
}

async function autoReplyRequest(form: FormData) {
  const access = await replier();
  const back = backTo(form, INBOX);
  if (!access.canReply) redirect(withParams(back, { erro: "dono" }));
  const profile = (await inboxProfiles(access.accountId, access.allowed)).find((item) => item.id === form.get("profile"));
  if (!profile) redirect(withParams(back, { erro: "other" }));
  return { accountId: access.accountId, profile, back };
}

export async function turnOnAutoReplyAction(form: FormData) {
  const { accountId, profile, back } = await autoReplyRequest(form);
  if (form.get("confirm") !== "yes") redirect(withParams(back, { erro: "other" }));
  const done = await turnOnAutoReply(accountId, profile, { language: await currentLanguage(), expectedCredits: Number(form.get("expected") ?? Number.NaN) });
  revalidatePath(INBOX);
  redirect(withParams(back, done.ok ? { reply: "on" } : { erro: done.codigo }));
}

export async function turnOffAutoReplyAction(form: FormData) {
  const { accountId, profile, back } = await autoReplyRequest(form);
  await turnOffAutoReply(accountId, profile);
  revalidatePath(INBOX);
  revalidatePath(QUEUE);
  redirect(withParams(back, { reply: "off" }));
}
