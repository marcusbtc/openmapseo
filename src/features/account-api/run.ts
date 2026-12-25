import "server-only";

import { PAYMENT_REQUIRED, actionOpenWhileLocked } from "@/features/paywall/rule";
import { accountLocked } from "@/features/paywall/store";
import { currentHostedState } from "@/platform/hosted/account";
import { limitExceeded as rateLimitExceeded, secondsUntilReset, usedInWindow } from "@/platform/rate-limit";

import type { AccountAction, AccountContext } from "./action";
import { databaseReplayStore } from "./idempotency-store";
import { replayOnce, type ReplayStore } from "./idempotency";
import { accountKeyFromHeader } from "./keys";
import { checkPerson } from "./owner";
import { CALLS_PER_MINUTE } from "./rate";
import { AccountApiError, canUse, parseInput } from "./tools";

const MINUTE_MS = 60_000;
const RATE_BUCKET = "account-api";

export async function authenticateAccount(request: Request): Promise<AccountContext> {
  const key = await accountKeyFromHeader(request.headers.get("authorization"));
  if (!key) {
    throw new AccountApiError(401, "invalid_key", "Send the account key in Authorization: Bearer oms_… (Open Map SEO › Connections › API and MCP).");
  }
  await checkPerson({ accountId: key.accountId, key });
  return { accountId: key.accountId, key, locked: await accountLocked(key.accountId) };
}

export function rateLimitHeaders(context: AccountContext): Record<string, string> {
  const used = usedInWindow(RATE_BUCKET, context.key.id);
  const reset = used > 0 ? (secondsUntilReset(RATE_BUCKET, context.key.id) ?? MINUTE_MS / 1000) : MINUTE_MS / 1000;
  return { "X-RateLimit-Limit": String(CALLS_PER_MINUTE), "X-RateLimit-Remaining": String(Math.max(0, CALLS_PER_MINUTE - used)), "X-RateLimit-Reset": String(reset) };
}

function conform(action: AccountAction, data: unknown): unknown {
  const parsed = action.output.safeParse(data);
  if (parsed.success) return parsed.data;
  console.error("[account-api] output of", action.name, "does not match its schema:", parsed.error.issues[0]?.path.join("."), parsed.error.issues[0]?.message);
  return data;
}

export async function runAccountAction(context: AccountContext, action: AccountAction, raw: unknown, replayStore: ReplayStore = databaseReplayStore): Promise<unknown> {
  await Promise.all([checkPerson(context, action.permission), currentHostedState()]);
  if (context.locked && !actionOpenWhileLocked(action.name)) throw new AccountApiError(PAYMENT_REQUIRED.status, PAYMENT_REQUIRED.code, PAYMENT_REQUIRED.message);
  if (!canUse(context.key, action)) throw new AccountApiError(403, "missing_scope", `This key lacks the "${action.scope}" scope for ${action.name}.`);
  if (rateLimitExceeded(RATE_BUCKET, context.key.id, CALLS_PER_MINUTE, MINUTE_MS)) {
    throw new AccountApiError(429, "rate_limited", `Limit of ${CALLS_PER_MINUTE} calls per minute. Try again shortly.`, secondsUntilReset(RATE_BUCKET, context.key.id) ?? MINUTE_MS / 1000);
  }
  const args = parseInput(action, raw);
  const run = () => action.run(context, args);
  const key = args.idempotency_key;
  const data = action.idempotency === "replay" && typeof key === "string" ? await replayOnce(replayStore, { accountId: context.accountId, action: action.name, key }, run) : await run();
  return conform(action, data);
}
