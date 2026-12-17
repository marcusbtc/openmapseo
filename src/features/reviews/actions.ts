"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { auth } from "@/platform/auth/auth";

import { requirePrimaryClient, requirePermission } from "@/features/team/scope";

import { reviewsContext } from "./account";
import { fetchedDestination } from "./fetch-result";
import { approveReply, deliverReply, draftReply, markReviewsSeen, publishReply, rejectReply, syncGoogleReviews } from "./replies";

async function requireAccount() {
  const ctx = await reviewsContext();
  if (!ctx) redirect("/app");
  await requirePermission("escrever");
  await requirePrimaryClient();
  return ctx;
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

export async function requestDraftAction(form: FormData) {
  const ctx = await requireAccount();
  const r = await draftReply(ctx, String(form.get("id") ?? ""));
  await goBack(form, r.ok, r.ok ? undefined : r.codigo);
}

export async function approveAction(form: FormData) {
  const ctx = await requireAccount();
  const r = await approveReply(ctx.accountId, String(form.get("id") ?? ""));
  await goBack(form, r.ok);
}

export async function rejectAction(form: FormData) {
  const ctx = await requireAccount();
  const r = await rejectReply(ctx.accountId, String(form.get("id") ?? ""));
  await goBack(form, r.ok);
}

export async function deliverAction(form: FormData) {
  const ctx = await requireAccount();
  const r = await deliverReply(ctx.accountId, String(form.get("id") ?? ""), ctx.telefone);
  if (!r.ok) {
    await goBack(form, false);
    return;
  }
  revalidateReviews();
  redirect(r.link);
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
  const r = await publishReply(ctx.accountId, String(form.get("id") ?? ""), seen);
  await goBack(form, r.ok, r.ok ? undefined : r.codigo);
}

export async function markSeenAction(form: FormData) {
  const ctx = await requireAccount();
  await markReviewsSeen(ctx.accountId);
  await goBack(form, true);
}
