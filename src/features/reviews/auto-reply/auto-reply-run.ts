import "server-only";

import { db } from "@/platform/db/db";
import type { GoogleErrorCode } from "@/platform/google-business/local-posts-api";
import { reportJobError } from "@/platform/observability/jobs";
import { forEachLimited } from "@/platform/cron/pool";

import { autoReplyTargets, freshReview, googleConnected, standDownUnowned, stillOn, type AutoReplyTarget } from "./auto-reply";
import { writeAutoDraft } from "./auto-reply-draft";
import { AUTO_REPLY_ATTEMPTS, AUTO_REPLY_MIN_STARS, AUTO_REPLY_PER_RUN, oldestAnswered, retryDelayMs, sameReply, type AutoReplyProblem, type HeldReason } from "./auto-reply-model";
import { dropAnswered, publishAutoReply } from "./auto-reply-publish";
import { AT_REST, heldData, leaveDraft, leaveFailed, recordSent, standDown, WORKING } from "./auto-reply-rows";
import { runReviewAutoSync } from "../sync/auto-sync";
import { realDraftDeps, type DraftDeps } from "../bulk-drafts";
import { googleFailure, realPublishDeps, type PublishDeps } from "../bulk-publish";
import { storedReviewText } from "../inbox/inbox-seed";
import { copyFromAccountReviews, releaseStale, storeReviews } from "../inbox/inbox-store";
import { unexpected } from "../inbox/inbox-sync";
import type { ReviewInput } from "@/platform/google-business/replies-api";
import { IN_FLIGHT } from "../stages";

const JOB = "review-auto-reply";
const LEASE_MS = 5 * 60_000;
const ACCOUNTS_AT_ONCE = 4;
const AI_FAILURES_IN_A_ROW = 2;
const DEFAULT_BUDGET_MS = 200_000;
const REVIEWS_BUDGET_MS = 240_000;
const REPLIES_FLOOR_MS = 60_000;

export type AutoReplyDeps = { draft: DraftDeps; publish: Omit<PublishDeps, "perRun"> };

const realAutoReplyDeps = async (): Promise<AutoReplyDeps> => ({ draft: await realDraftDeps(), publish: realPublishDeps() });

export type AutoReplyRun = { profiles: number; published: number; held: number; retried: number; errors: number };

type Row = {
  id: string;
  accountId: string;
  reviewName: string;
  location: string;
  author: string;
  stars: number;
  text: string;
  reviewedAt: Date;
  googleReply: string | null;
  state: string;
  draft: string | null;
  autoState: string | null;
  autoFailures: number;
};

type Step =
  | { kind: "published" }
  | { kind: "held" }
  | { kind: "skipped" }
  | { kind: "drafted" }
  | { kind: "retry"; problem: AutoReplyProblem | null }
  | { kind: "stop"; problem: AutoReplyProblem | null };

const HELD: Step = { kind: "held" };
const SKIPPED: Step = { kind: "skipped" };

class ProfileRun {
  constructor(
    readonly target: AutoReplyTarget,
    readonly deps: AutoReplyDeps,
  ) {}

  now = () => this.deps.publish.now();

  async candidates(limit: number): Promise<Row[]> {
    const { accountId, since, profile } = this.target;
    const at = this.now();
    const due = Array.from({ length: AUTO_REPLY_ATTEMPTS - 1 }, (_, index) => ({ autoFailures: index + 1, autoAt: { lt: new Date(at.getTime() - retryDelayMs(index + 1)) } }));
    const here = { accountId, location: profile.location };
    const working = await db.profileReview.findMany({
      where: { ...here, ...WORKING, state: { notIn: [...IN_FLIGHT] }, reviewedAt: { gte: since }, OR: [{ autoFailures: 0 }, ...due] },
      orderBy: [{ autoFailures: "asc" }, { reviewedAt: "asc" }],
      take: limit,
    });
    const fresh = await db.profileReview.findMany({ where: { ...here, ...freshReview(since, at) }, orderBy: { reviewedAt: "asc" }, take: limit - working.length });
    return [...working.filter((row) => row.draft), ...working.filter((row) => !row.draft), ...fresh];
  }

  async holdTooLate(): Promise<number> {
    const { accountId, since, profile } = this.target;
    const at = this.now();
    const late = { location: profile.location, reviewedAt: { gte: since, lt: oldestAnswered(at) } };
    const working = await standDown(accountId, late, "too_late", at);
    const fresh = await db.profileReview.updateMany({ where: { accountId, ...late, state: "none", autoState: null, googleReply: null }, data: heldData("too_late", at) });
    return working + fresh.count;
  }

  async answer(row: Row): Promise<Step> {
    if (!(await stillOn(this.target, row.reviewedAt))) return { kind: "stop", problem: null };
    if (row.autoState === null && !(await this.adopt(row))) return SKIPPED;
    if (row.googleReply !== null) return this.alreadyAnswered(row, row.googleReply);
    if (row.state === "none") {
      const step = await this.draft(row);
      if (step.kind !== "drafted") return step;
    }
    return this.publish(row);
  }

  private async adopt(row: Row): Promise<boolean> {
    const done = await db.profileReview.updateMany({ where: { id: row.id, state: "none", autoState: null, googleReply: null }, data: { ...WORKING, autoAt: this.now() } });
    return done.count === 1;
  }

  private async alreadyAnswered(row: Row, reply: string): Promise<Step> {
    if (row.draft && sameReply(row.draft, reply)) return (await recordSent(row.id, AT_REST, reply, this.now())) ? { kind: "published" } : SKIPPED;
    return (await dropAnswered(row, AT_REST, reply, this.now())) ? HELD : SKIPPED;
  }

  private async draft(row: Row): Promise<Step> {
    const live = await this.readLive(row);
    if (!live.ok) return this.googleFailed(row, live.code);
    await storeReviews(row.accountId, row.location, [live.review], this.now());
    if (live.review.respostaGoogle !== null) return this.alreadyAnswered(row, live.review.respostaGoogle);
    if (live.review.estrelas < AUTO_REPLY_MIN_STARS) return this.giveUp(row, "low_rating");
    const current = { ...row, stars: live.review.estrelas, text: storedReviewText(live.review.texto) };
    const result = await writeAutoDraft(this.target, current, this.deps.draft);
    switch (result) {
      case "drafted":
        return { kind: "drafted" };
      case "refused":
        return HELD;
      case "busy":
        return SKIPPED;
      case "ai_unavailable":
        return this.deps.draft.config ? this.retry(row, "ai_unavailable", "ai_unavailable") : { kind: "stop", problem: "ai_unavailable" };
      case "turned_off":
      case "price_changed":
      case "no_credits":
        return { kind: "stop", problem: null };
    }
  }

  private async readLive(row: Row): Promise<{ ok: true; review: ReviewInput } | { ok: false; code: GoogleErrorCode }> {
    const { open, pace } = this.deps.publish;
    await pace.wait(row.location);
    try {
      return { ok: true, review: await open(row.accountId, (google) => google.read(row.location, row.reviewName)) };
    } catch (error) {
      if (unexpected(error)) throw error;
      return { ok: false, code: googleFailure(error).code };
    }
  }

  private async publish(row: Row): Promise<Step> {
    const done = await publishAutoReply(this.target, row, this.deps.publish);
    if (done.status === "published") return { kind: "published" };
    if (done.status === "skipped") return done.code === "turned_off" ? { kind: "stop", problem: null } : HELD;
    return this.googleFailed(row, done.code as GoogleErrorCode | null);
  }

  private async googleFailed(row: Row, code: GoogleErrorCode | null): Promise<Step> {
    switch (code) {
      case "token":
      case "permissao":
      case "api_desligada":
        return { kind: "stop", problem: "google_access" };
      case "recusado":
      case "nao_encontrado":
        return this.giveUp(row, "google_refused");
      case "indisponivel":
        return this.retry(row, "google_refused", null);
      default:
        return { kind: "stop", problem: null };
    }
  }

  private async giveUp(row: Row, reason: HeldReason): Promise<Step> {
    const at = this.now();
    const held = (await leaveFailed(row, reason, at)) || (await leaveDraft(row, AT_REST, reason, at));
    return held ? HELD : SKIPPED;
  }

  private async retry(row: Row, reason: HeldReason, problem: AutoReplyProblem | null): Promise<Step> {
    const failures = row.autoFailures + 1;
    if (failures >= AUTO_REPLY_ATTEMPTS) return this.giveUp(row, reason);
    await db.profileReview.updateMany({ where: { id: row.id, ...WORKING }, data: { autoFailures: failures, autoAt: this.now() } });
    return { kind: "retry", problem };
  }
}

async function lease(target: AutoReplyTarget, now: Date): Promise<Date | null> {
  const until = new Date(now.getTime() + LEASE_MS);
  const done = await db.reviewAutoReply.updateMany({ where: { id: target.settingId, status: "on", OR: [{ claimedUntil: null }, { claimedUntil: { lt: now } }] }, data: { claimedUntil: until } });
  return done.count === 1 ? until : null;
}

async function answerProfile(run: ProfileRun, expired: () => boolean, out: AutoReplyRun): Promise<AutoReplyProblem | null> {
  if (!(await googleConnected(run.target.accountId))) return "google_access";
  out.held += await run.holdTooLate();
  const rows = await run.candidates(AUTO_REPLY_PER_RUN);
  let problem = rows.length ? null : (run.target.problem as AutoReplyProblem | null);
  let aiFailures = 0;
  for (const row of rows) {
    if (expired()) break;
    const step = await run.answer(row);
    if (step.kind === "published") out.published += 1;
    if (step.kind === "held") out.held += 1;
    if (step.kind === "retry") out.retried += 1;
    if (step.kind === "stop") return step.problem ?? problem;
    problem = step.kind === "retry" ? step.problem : step.kind === "skipped" ? problem : null;
    aiFailures = problem === "ai_unavailable" ? aiFailures + 1 : 0;
    if (aiFailures >= AI_FAILURES_IN_A_ROW) break;
  }
  return problem;
}

async function runProfile(target: AutoReplyTarget, deps: AutoReplyDeps, expired: () => boolean, out: AutoReplyRun): Promise<void> {
  const started = deps.publish.now();
  const until = await lease(target, started);
  if (!until) return;
  out.profiles += 1;
  let problem = target.problem;
  try {
    problem = await answerProfile(new ProfileRun(target, deps), expired, out);
  } finally {
    await db.reviewAutoReply.updateMany({ where: { id: target.settingId, claimedUntil: until }, data: { claimedUntil: null, lastRunAt: started, problem } });
  }
}

async function runAccount(accountId: string, deps: AutoReplyDeps, expired: () => boolean, out: AutoReplyRun): Promise<void> {
  const now = deps.publish.now();
  await copyFromAccountReviews(accountId);
  await releaseStale(accountId, now);
  const targets = await autoReplyTargets(accountId);
  out.held += await standDownUnowned(accountId, targets, now);
  for (const target of targets) {
    if (expired()) return;
    await runProfile(target, deps, expired, out);
  }
}

async function accountsToRun(): Promise<string[]> {
  const [settings, rows] = await Promise.all([
    db.reviewAutoReply.findMany({ where: { status: "on" }, orderBy: { lastRunAt: { sort: "asc", nulls: "first" } }, select: { accountId: true } }),
    db.profileReview.findMany({ where: WORKING, distinct: ["accountId"], select: { accountId: true } }),
  ]);
  return [...new Set([...settings, ...rows].map((row) => row.accountId))];
}

export async function runAutoReplies(given?: AutoReplyDeps, options: { budgetMs?: number } = {}): Promise<AutoReplyRun> {
  const started = Date.now();
  const deps = given ?? (await realAutoReplyDeps());
  const expired = () => Date.now() - started >= (options.budgetMs ?? DEFAULT_BUDGET_MS);
  const out: AutoReplyRun = { profiles: 0, published: 0, held: 0, retried: 0, errors: 0 };
  await forEachLimited(await accountsToRun(), ACCOUNTS_AT_ONCE, async (accountId) => {
    if (expired()) return;
    try {
      await runAccount(accountId, deps, expired, out);
    } catch (error) {
      out.errors += 1;
      await reportJobError(JOB, error, { accountId });
    }
  });
  return out;
}

export async function fetchAndAnswerReviews() {
  const started = Date.now();
  const reviews = await runReviewAutoSync();
  const autoReplies = await runAutoReplies(undefined, { budgetMs: Math.max(REPLIES_FLOOR_MS, REVIEWS_BUDGET_MS - (Date.now() - started)) });
  return { reviews, autoReplies };
}
