import "server-only";

import { ConnectionError, isTokenFailure } from "@/platform/google-connection/types";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/platform/db/db";
import { LocalPostsError, type GoogleErrorCode } from "@/platform/google-business/local-posts-api";
import type { LocationsGoogle } from "@/platform/google-business/replies";
import { RESPONSE_MAX_BYTES } from "@/platform/google-business/replies-api";

import { takeOver } from "./auto-reply/auto-reply-rows";
import { locationsOf, type InboxProfile, type InboxState } from "./inbox/inbox";
import { CLAIM_MS, releaseStale, STOPPED } from "./inbox/inbox-store";
import { realSyncDeps, type OpenGoogle } from "./inbox/inbox-sync";
import { sharedPacer, type Pacer } from "./sync/throttle";

import { APPROVE_MAX, PUBLISH_PER_RUN } from "./limits";

export { APPROVE_MAX, PUBLISH_PER_RUN };

export type ApproveItem = { id: string; text?: string | null };

type PublishStatus = "published" | "failed" | "skipped" | "queued";

export type PublishItemResult = { id: string; status: PublishStatus; text: string | null; code: string | null; message: string | null };

export type ApproveResult =
  | { ok: true; results: PublishItemResult[]; published: number; failed: number; skipped: number; queued: number }
  | { ok: false; codigo: "vazio" | "muitos" | `g_${GoogleErrorCode}` };

export type PublishDeps = { open: OpenGoogle; pace: Pacer; now: () => Date; perRun: number; ownText?: boolean };

const APPROVABLE: InboxState[] = ["awaiting", "approved", "failed"];
const APPROVABLE_WITH_OWN_TEXT: InboxState[] = [...APPROVABLE, "none"];

export type ClaimedReply = { id: string; reviewName: string; location: string; draft: string; stars: number; text: string };

export type SendCheck = { kind: "send" } | { kind: "stop"; code: string } | { kind: "sent"; text: string };

export type PublishGuard = {
  owns: Prisma.ProfileReviewWhereInput;
  check: (google: LocationsGoogle, claimed: ClaimedReply) => Promise<SendCheck>;
  published: (text: string, at: Date) => Prisma.ProfileReviewUpdateManyMutationInput;
};

export const realPublishDeps = (): PublishDeps => ({ open: realSyncDeps().open, pace: sharedPacer(), now: () => new Date(), perRun: PUBLISH_PER_RUN });

type TextProblem = "vazio" | "longo";

function cleanReply(text: string): { ok: true; text: string } | { ok: false; code: TextProblem } {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return { ok: false, code: "vazio" };
  if (Buffer.byteLength(clean, "utf8") > RESPONSE_MAX_BYTES) return { ok: false, code: "longo" };
  return { ok: true, text: clean };
}

export function googleFailure(error: unknown): { code: GoogleErrorCode; message: string | null } {
  if (error instanceof LocalPostsError) return { code: error.code, message: error.detail };
  if (isTokenFailure(error) || error instanceof ConnectionError) return { code: "token", message: null };
  return { code: "indisponivel", message: null };
}

const result = (id: string, status: PublishStatus, extra: Partial<PublishItemResult> = {}): PublishItemResult => ({ id, status, text: null, code: null, message: null, ...extra });

async function approveOne(accountId: string, locations: readonly string[], item: ApproveItem, owns: PublishGuard["owns"], ownText: boolean): Promise<PublishItemResult | null> {
  const from = ownText && typeof item.text === "string" ? APPROVABLE_WITH_OWN_TEXT : APPROVABLE;
  const row = await db.profileReview.findFirst({ where: { accountId, reviewName: item.id, location: { in: [...locations] }, ...owns }, select: { id: true, state: true, draft: true, googleReply: true } });
  if (!row) return result(item.id, "skipped", { code: "nao_encontrada" });
  if (row.state === "published" || row.state === "publishing") return result(item.id, "skipped", { code: "ja_publicada" });
  if (row.googleReply !== null) return result(item.id, "skipped", { code: "respondida" });
  if (!from.some((state) => state === row.state)) return result(item.id, "skipped", { code: "fase" });
  const source = typeof item.text === "string" ? item.text : (row.draft ?? "");
  const text = cleanReply(source);
  if (!text.ok) return result(item.id, "skipped", { code: `texto_${text.code}` });
  const done = await db.profileReview.updateMany({
    where: { id: row.id, state: { in: from }, googleReply: null, ...owns },
    data: { state: "approved", draft: text.text },
  });
  return done.count === 1 ? null : result(item.id, "skipped", { code: "ja_publicada" });
}

async function claim(id: string, now: Date, owns: PublishGuard["owns"]): Promise<(ClaimedReply & { claimedUntil: Date }) | null> {
  const claimedUntil = new Date(now.getTime() + CLAIM_MS);
  const done = await db.profileReview.updateMany({ where: { id, state: "approved", googleReply: null, ...owns }, data: { state: "publishing", claimedUntil } });
  if (done.count !== 1) return null;
  const row = await db.profileReview.findUnique({ where: { id }, select: { id: true, reviewName: true, location: true, draft: true, stars: true, text: true } });
  return row?.draft ? { ...row, draft: row.draft, claimedUntil } : null;
}

export async function approveMany(accountId: string, profiles: readonly InboxProfile[], items: readonly ApproveItem[], deps: PublishDeps = realPublishDeps(), guard?: PublishGuard): Promise<ApproveResult> {
  const unique = [...new Map(items.filter((item) => typeof item.id === "string" && item.id.length > 0 && item.id.length <= 300).map((item) => [item.id, item])).values()];
  if (!unique.length) return { ok: false, codigo: "vazio" };
  if (unique.length > APPROVE_MAX) return { ok: false, codigo: "muitos" };
  await releaseStale(accountId, deps.now());
  const owns = guard?.owns ?? {};
  const locations = locationsOf(profiles, { profileId: null });
  if (!guard) await takeOver(accountId, { reviewName: { in: unique.map((item) => item.id) }, location: { in: locations } }, deps.now());
  const results = new Map<string, PublishItemResult>();
  const ready: string[] = [];
  for (const item of unique) {
    const refused = await approveOne(accountId, locations, item, owns, deps.ownText === true);
    if (refused) results.set(item.id, refused);
    else ready.push(item.id);
  }
  const rows = await db.profileReview.findMany({ where: { accountId, reviewName: { in: ready } }, select: { id: true, reviewName: true, location: true } });
  const rowOf = new Map(rows.map((row) => [row.reviewName, row]));
  const batch = ready.slice(0, deps.perRun);
  for (const name of ready.slice(deps.perRun)) results.set(name, result(name, "queued"));
  let stop: { code: GoogleErrorCode; message: string | null } | null = null;
  if (batch.length) {
    try {
      await deps.open(accountId, async (google) => {
        for (const name of batch) {
          if (stop) {
            results.set(name, result(name, "queued", { code: stop.code }));
            continue;
          }
          const row = rowOf.get(name);
          if (row) await deps.pace.wait(row.location);
          const claimed = row ? await claim(row.id, deps.now(), owns) : null;
          if (!claimed) {
            results.set(name, result(name, "skipped", { code: "ja_publicada" }));
            continue;
          }
          const { id } = claimed;
          const held = { id, state: "publishing", claimedUntil: claimed.claimedUntil };
          try {
            const checked = guard ? await guard.check(google, claimed) : { kind: "send" as const };
            if (checked.kind === "stop") {
              results.set(name, result(name, "skipped", { code: checked.code }));
              continue;
            }
            const sent = checked.kind === "sent" ? checked.text : await google.reply(claimed.location, claimed.reviewName, claimed.draft);
            const at = deps.now();
            await db.profileReview.updateMany({
              where: { id, OR: [held, { state: "failed", errorCode: STOPPED }] },
              data: { state: "published", googleReply: sent, publishedAt: at, claimedUntil: null, errorCode: null, errorText: null, ...guard?.published(sent, at) },
            });
            results.set(name, result(name, "published", { text: sent }));
          } catch (error) {
            const failure = googleFailure(error);
            if (failure.code === "limite" || failure.code === "token") {
              await db.profileReview.updateMany({ where: held, data: { state: "approved", claimedUntil: null, errorCode: failure.code, errorText: failure.message } });
              results.set(name, result(name, "queued", { code: failure.code, message: failure.message }));
              stop = failure;
              continue;
            }
            await db.profileReview.updateMany({ where: held, data: { state: "failed", claimedUntil: null, errorCode: failure.code, errorText: failure.message } });
            results.set(name, result(name, "failed", { code: failure.code, message: failure.message, text: claimed.draft }));
          }
        }
      });
    } catch (error) {
      const failure = googleFailure(error);
      for (const name of batch) if (!results.has(name)) results.set(name, result(name, "queued", { code: failure.code }));
      if (![...results.values()].some((item) => item.status === "published" || item.status === "failed")) return { ok: false, codigo: `g_${failure.code}` };
    }
  }
  const ordered = unique.map((item) => results.get(item.id) ?? result(item.id, "queued"));
  const count = (status: PublishStatus) => ordered.filter((item) => item.status === status).length;
  return { ok: true, results: ordered, published: count("published"), failed: count("failed"), skipped: count("skipped"), queued: count("queued") };
}
