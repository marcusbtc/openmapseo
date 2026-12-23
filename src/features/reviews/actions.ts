"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/platform/auth/auth";

import { requirePrimaryClient, requirePermission } from "@/features/team/scope";

import { readAccount, reviewsContext } from "./account";
import { fetchedDestination } from "./fetch-result";
import { approveReply, draftReply, markReviewsSeen, publishReply, rejectReply, syncGoogleReviews } from "./replies";
import { reviewLocations, reviewVisible, visibleState } from "./review-scope";

async function requireAccount() {
  const ctx = await reviewsContext();
  if (!ctx) redirect("/app");
  const scope = await requirePermission("escrever");
  await requirePrimaryClient();
  return { ...ctx, locations: await reviewLocations(scope) };
}

function destination(form: FormData): string {
  const back = String(form.get("volta") ?? "");
  if (!back.startsWith("/app/reviews") || back.startsWith("//") || back.includes("://")) {
    return "/app/reviews";
  }
  return back.slice(0, 300);
}

function withError(back: string, error: string): string {
  return `${back}${back.includes("?") ? "&" : "?"}erro=${encodeURIComponent(error)}`;
}

function revalidateReviews() {
  for (const path of ["/app/reviews", "/app/reviews/all", "/app/reviews/queue"]) revalidatePath(path);
}

async function goBack(form: FormData, ok: boolean, error = "fase") {
  revalidateReviews();
  redirect(ok ? destination(form) : withError(destination(form), error));
}

async function requireOwner(form: FormData) {
  const [ctx, session] = await Promise.all([requireAccount(), auth()]);
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") await goBack(form, false, "dono");
  return ctx;
}

async function visibleReview(form: FormData, ctx: { locations: readonly string[] | null }): Promise<string> {
  const id = String(form.get("id") ?? "");
  if (!reviewVisible(id, ctx.locations)) await goBack(form, false);
  return id;
}

export async function requestDraftAction(form: FormData) {
  const ctx = await requireAccount();
  const r = await draftReply(ctx, await visibleReview(form, ctx));
  await goBack(form, r.ok, r.ok ? undefined : r.codigo);
}

export async function approveAction(form: FormData) {
  const ctx = await requireAccount();
  const r = await approveReply(ctx.accountId, await visibleReview(form, ctx));
  await goBack(form, r.ok);
}

export async function rejectAction(form: FormData) {
  const ctx = await requireAccount();
  const r = await rejectReply(ctx.accountId, await visibleReview(form, ctx));
  await goBack(form, r.ok);
}

export async function searchGoogleAction(form: FormData) {
  const ctx = await requireOwner(form);
  const r = await syncGoogleReviews(ctx.accountId);
  if (!r.ok) return goBack(form, false, r.codigo);
  revalidateReviews();
  redirect(fetchedDestination(destination(form), r.total));
}

export async function publishGoogleAction(form: FormData) {
  const ctx = await requireOwner(form);
  const seen = String(form.get("texto") ?? "").replace(/\r\n/g, "\n");
  const r = await publishReply(ctx.accountId, await visibleReview(form, ctx), seen);
  await goBack(form, r.ok, r.ok ? undefined : r.codigo);
}

export async function markSeenAction(form: FormData) {
  const ctx = await requireAccount();
  await markReviewsSeen(ctx.accountId, ctx.locations ? visibleState(await readAccount(ctx.accountId), ctx.locations).avaliacoes.map((review) => review.id) : undefined);
  await goBack(form, true);
}
