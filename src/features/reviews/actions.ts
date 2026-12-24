"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/platform/auth/auth";

import { withBusiness } from "@/features/businesses/address";
import { businessForAction, type ScopedBusiness } from "@/features/businesses/scoped-business";
import { currentScope } from "@/features/team/scope";

import { readBusinessReviews, reviewsContext, type ReviewsContext } from "./account";
import { fetchedDestination } from "./sync/fetch-result";
import { approveReply, draftReply, markReviewsSeen, publishReply, rejectReply, syncGoogleReviews } from "./replies";
import { reviewsOf, type OwnsReview } from "./review-scope";

type Work = ReviewsContext & { business: ScopedBusiness; owns: OwnsReview; back: string };

function destination(form: FormData, businessId: string): string {
  const back = String(form.get("volta") ?? "");
  const known = back.startsWith("/app/reviews") && !back.includes("://");
  return withBusiness(known ? back.slice(0, 300) : "/app/reviews", businessId);
}

async function openWork(form: FormData): Promise<Work> {
  const [ctx, scope] = await Promise.all([reviewsContext(), currentScope()]);
  if (!ctx || !scope) redirect("/app");
  const { business } = await businessForAction(form.get("business"));
  return { ...ctx, business, owns: await reviewsOf(ctx.accountId, business, scope.perfis !== null), back: destination(form, business.id) };
}

function withError(back: string, error: string): string {
  return `${back}${back.includes("?") ? "&" : "?"}erro=${encodeURIComponent(error)}`;
}

function revalidateReviews() {
  for (const path of ["/app/reviews", "/app/reviews/all", "/app/reviews/queue"]) revalidatePath(path);
}

function goBack(work: Work, ok: boolean, error = "fase"): never {
  revalidateReviews();
  redirect(ok ? work.back : withError(work.back, error));
}

async function openGoogleWork(form: FormData): Promise<Work> {
  const [work, session] = await Promise.all([openWork(form), auth()]);
  const role = session?.user?.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") goBack(work, false, "dono");
  if (!work.business.googleLocation) goBack(work, false, "sem_google");
  return work;
}

function ownReview(form: FormData, work: Work): string {
  const id = String(form.get("id") ?? "");
  if (!work.owns(id)) goBack(work, false);
  return id;
}

export async function requestDraftAction(form: FormData) {
  const work = await openWork(form);
  const r = await draftReply(work, ownReview(form, work));
  goBack(work, r.ok, r.ok ? undefined : r.codigo);
}

export async function approveAction(form: FormData) {
  const work = await openWork(form);
  const r = await approveReply(work.accountId, ownReview(form, work));
  goBack(work, r.ok);
}

export async function rejectAction(form: FormData) {
  const work = await openWork(form);
  const r = await rejectReply(work.accountId, ownReview(form, work));
  goBack(work, r.ok);
}

export async function searchGoogleAction(form: FormData) {
  const work = await openGoogleWork(form);
  const r = await syncGoogleReviews(work.accountId, work.business.googleLocation);
  if (!r.ok) return goBack(work, false, r.codigo);
  revalidateReviews();
  redirect(fetchedDestination(work.back, r.fetched));
}

export async function publishGoogleAction(form: FormData) {
  const work = await openGoogleWork(form);
  const seen = String(form.get("texto") ?? "").replace(/\r\n/g, "\n");
  const r = await publishReply(work.accountId, work.business.googleLocation, ownReview(form, work), seen);
  goBack(work, r.ok, r.ok ? undefined : r.codigo);
}

export async function markSeenAction(form: FormData) {
  const work = await openWork(form);
  await markReviewsSeen(work.accountId, (await readBusinessReviews(work.accountId, work.owns)).avaliacoes.map((review) => review.id));
  goBack(work, true);
}
