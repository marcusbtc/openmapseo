import "server-only";

import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import { systemSecret } from "@/platform/crypto/secret";

import type { AccountAction, AccountContext } from "../action";
import { AccountApiError } from "../failures";
import { replayOnce } from "../idempotency";
import { databaseReplayStore } from "../idempotency-store";
import { costsCredits, whatItDoes, withBalance } from "./approval-question";

type Arguments = Record<string, unknown>;

export type ApprovalWay = "code" | "dialog";

export const CONFIRM_CODE = "confirm_code";
const CODE_MINUTES = 30;
const MINUTE_MS = 60_000;

const FREE_RUNS = new Set(["preview_google_listing", "preview_google_services"]);
const REACHES_OTHERS = new Set([
  "cancel_subscription", "check_alerts", "invite_team_member", "keep_profile_change", "restore_profile_change", "save_report_schedule", "send_report", "send_test_alert", "update_alert_settings", "update_team_member",
]);
const REPEATS_WITHOUT_HARM = new Set(["approve_review_replies_bulk", "publish_review_reply"]);
const CONFIRM_FIELD = z.string().max(100).optional().describe("Leave it out first. The answer gives it, with what to ask the person.");

const whenToSend = (question: string) =>
  costsCredits(question)
    ? "The person approved it only if one of their messages says yes after you told them this cost, or names this cost. Asking for the work is not enough, because they have not seen the price."
    : "The person approved it only if they told you to publish, send or delete exactly these items, even when they left the words to you, or read this and said yes. Asking you to look after something is not enough.";

export class NeedsApproval extends AccountApiError {
  constructor(readonly question: string, readonly pass: string, way: ApprovalWay, wrongCode: boolean) {
    super(409, "confirmation_required", way === "dialog" ? `Nothing was done yet. ${question}` : `${wrongCode ? "This confirm_code is not for this call as it is now, or it is too old. " : ""}Nothing was done yet. ${question}\n${whenToSend(question)} In that case send the same call again now with ${CONFIRM_CODE} "${pass}", without asking twice. In any other case stop here, tell the person this and wait for a yes. The code lasts ${CODE_MINUTES} minutes and pays once, so it also serves to try again after a failure.`);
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

function approvedInput(action: AccountAction, way: ApprovalWay): z.ZodObject {
  const asked = "confirm" in action.input.shape ? action.input.omit({ confirm: true }) : action.input;
  return (way === "code" ? asked.extend({ [CONFIRM_CODE]: CONFIRM_FIELD }) : asked).strict();
}

export function withApproval(action: AccountAction, way: ApprovalWay): AccountAction {
  if (!needsApproval(action)) return action;
  const confirmed = "confirm" in action.input.shape ? { confirm: true } : {};
  return {
    ...action,
    destructive: true,
    input: approvedInput(action, way),
    async run(context, sent) {
      const { [CONFIRM_CODE]: written, ...args } = sent;
      const run = () => action.run(context, { ...args, ...confirmed });
      if (onlyLooks(action, args)) return run();
      const call = { context, action, args, what: await whatItDoes(context, action, args) };
      const code = way === "dialog" ? context.approval : written;
      if (typeof code === "string" && codeHolds(call, code)) return REPEATS_WITHOUT_HARM.has(action.name) ? run() : replayOnce(databaseReplayStore, { accountId: context.accountId, action: `approved:${action.name}`, key: code }, run);
      throw new NeedsApproval(await withBalance(context, call.what), approvalCode(call), way, typeof written === "string");
    },
  };
}
