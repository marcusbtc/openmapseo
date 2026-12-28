import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { systemSecret } from "@/platform/crypto/secret";

import type { AccountAction, AccountContext } from "../action";
import { AccountApiError } from "../failures";
import { replayOnce } from "../idempotency";
import { databaseReplayStore } from "../idempotency-store";
import { offerAllowance, takeFromAllowance } from "./allowance";
import { costOnce, whatItDoes, withBalance } from "./approval-question";
import { decisionOn, forgetUnused, isDecided, LINK_HOURS } from "./approval-request";

type Arguments = Record<string, unknown>;

export type ApprovalWay = "link" | "dialog";

export const CONFIRM_CODE = "confirm_code";
const CODE_MINUTES = 30;
const MINUTE_MS = 60_000;

const FREE_RUNS = new Set(["preview_google_listing", "preview_google_services"]);
const REACHES_OTHERS = new Set([
  "cancel_subscription", "check_alerts", "invite_team_member", "keep_profile_change", "restore_profile_change", "save_report_schedule", "send_report", "send_test_alert", "update_alert_settings", "update_team_member",
]);
const REPEATS_WITHOUT_HARM = new Set(["approve_review_replies_bulk", "publish_review_reply"]);
const CONFIRM_FIELD = z.string().max(100).optional();
const PUBLISHED_FROM_A_CARD = new Set(["approve_review_replies_bulk"]);

const STILL_WAITING = "The person has not approved it on the page yet. ";
const WHAT_TO_DO = (url: string) =>
  `The person approves or refuses it on this page: ${url}\nTell them what it does and what it costs, give them this link and stop: only the page counts, so a yes in the chat is not enough. Send every other call that waits for a yes first, and then give one link for all: each link opens the same page with every request. Whatever they answer next, a yes in the chat too, send the same call again, unchanged, before you answer: it runs only if they approved on the page, and says so if they did not. The link lasts ${LINK_HOURS} hours.`;

const ASKS_FIRST = " First tell the person the cost in credits and wait for a yes.";
const ASKS_ON_A_PAGE = " The first call only asks, unless the daily limit of the person covers it: it runs when sent again after they approved on a page.";
const DECLINED = "The person declined, so nothing was done. Do not try it again unless they ask.";
const DECLINED_IN_WINDOW = "The window of the app answered no, so nothing was done. Say so. When the person did not see a window, or wants it after all, send the same call again.";
const WINDOW_CLOSED = "The window of the app closed without an answer, which is not a no. ";
const declined = () => new AccountApiError(409, "declined", DECLINED);
export const declinedInWindow = () => new AccountApiError(409, "declined", DECLINED_IN_WINDOW);

export class NeedsApproval extends AccountApiError {
  constructor(readonly question: string, readonly pass: string | null, readonly url?: string, before = "") {
    super(409, "confirmation_required", `Nothing was done yet. ${before}${question}${url ? `\n${WHAT_TO_DO(url)}` : ""}`);
  }
}

export const needsApproval = (action: AccountAction): boolean =>
  action.method === "POST" && ((action.scope === "run" && !FREE_RUNS.has(action.name)) || action.destructive === true || REACHES_OTHERS.has(action.name));

const onlyLooks = (action: AccountAction, args: Arguments) => args.dry_run === true || (action.name === "cluster_keyword_list" && args.method !== "ai");

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, inner]) => [name, sorted(inner)]));
}

type Call = { context: AccountContext; action: AccountAction; args: Arguments; what: string };

function signature({ context, action, args, what }: Call, until: number): string {
  const call = JSON.stringify([context.accountId, context.key.id, action.name, sorted({ ...args, idempotency_key: undefined }), what, until]);
  return createHmac("sha256", systemSecret()).update(createHash("sha256").update(call).digest()).digest("base64url").slice(0, 22);
}

export function approvalCode(call: Call, now = Date.now()): string {
  const until = Math.floor(now / MINUTE_MS) + CODE_MINUTES;
  return `${until.toString(36)}-${signature(call, until)}`;
}

export function codeHolds(call: Call, code: string, now = Date.now()): boolean {
  const cut = code.indexOf("-");
  const until = parseInt(code.slice(0, cut), 36);
  if (cut < 1 || !Number.isFinite(until) || until * MINUTE_MS < now) return false;
  const wanted = Buffer.from(signature(call, until));
  const sent = Buffer.from(code.slice(cut + 1));
  return wanted.length === sent.length && timingSafeEqual(wanted, sent);
}

export const callHash = (call: Call): string => signature(call, 0);

function approvedInput(action: AccountAction): z.ZodObject {
  const asked = "confirm" in action.input.shape ? action.input.omit({ confirm: true }) : action.input;
  return (PUBLISHED_FROM_A_CARD.has(action.name) ? asked.extend({ [CONFIRM_CODE]: CONFIRM_FIELD }) : asked).strict();
}

export const withoutCode = (action: AccountAction): AccountAction => (CONFIRM_CODE in action.input.shape ? { ...action, input: action.input.omit({ [CONFIRM_CODE]: true }).strict() } : action);

export function withApproval(action: AccountAction, way: ApprovalWay): AccountAction {
  if (!needsApproval(action)) return action;
  const confirmed = "confirm" in action.input.shape ? { confirm: true } : {};
  return {
    ...action,
    destructive: true,
    description: `${action.description.replace(ASKS_FIRST, "")}${way === "link" ? ASKS_ON_A_PAGE : ""}`,
    input: approvedInput(action),
    async run(context, sent) {
      const { [CONFIRM_CODE]: pressed, ...args } = sent;
      const run = () => action.run(context, { ...args, ...confirmed });
      if (onlyLooks(action, args)) return run();
      const asked = await whatItDoes(context, action, args);
      const call = { context, action, args, what: asked.text };
      const once = (key: string) => (REPEATS_WITHOUT_HARM.has(action.name) ? run() : replayOnce(databaseReplayStore, { accountId: context.accountId, action: `approved:${action.name}`, key }, run));
      const hash = callHash(call);
      const answer = way === "dialog" ? context.approval : undefined;
      const code = way === "link" ? pressed : typeof answer === "object" ? answer.accepted : undefined;
      if (typeof code === "string" && codeHolds(call, code)) {
        if (way === "dialog") await forgetUnused(context, hash);
        return once(code);
      }
      const cost = costOnce(asked);
      const closed = answer === "unanswered";
      if (way === "dialog" && !closed && !(await isDecided(context, hash))) {
        if (cost && (await takeFromAllowance(context.accountId, cost))) return run();
        await offerAllowance(context.accountId);
        throw new NeedsApproval(await withBalance(context, asked), approvalCode(call));
      }
      const decision = await decisionOn(context, { shown: asked.shown, hash });
      if (decision.state === "approved") return once(decision.id);
      if (decision.state === "declined") throw declined();
      if (cost && (await takeFromAllowance(context.accountId, cost))) return run();
      throw new NeedsApproval(await withBalance(context, asked), way === "link" && PUBLISHED_FROM_A_CARD.has(action.name) ? approvalCode(call) : null, decision.url, `${closed ? WINDOW_CLOSED : ""}${decision.again ? STILL_WAITING : ""}`);
    },
  };
}
