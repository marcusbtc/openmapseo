import "server-only";

import { ACCOUNT_SCOPES, scopesOf, type AccountScope } from "@/platform/auth/agents/account-scopes";

import type { AccountAction, AccountContext } from "../action";
import type { AccountApiError } from "../failures";
import type { ApprovalWay } from "./approval";

export type Arguments = Record<string, unknown>;

export type AgentSet = {
  instructions: (context: AccountContext) => string;
  listed: (context: AccountContext) => Promise<AccountAction[]>;
  named: (name: string) => AccountAction | undefined;
  prepared: (context: AccountContext, args: Arguments) => Promise<Arguments>;
  explained?: (error: AccountApiError) => AccountApiError;
};

export const APPROVAL: Record<ApprovalWay, string> = {
  link: "A call that spends credits, publishes on Google, writes to other people or deletes does nothing the first time: it answers confirmation_required with what it does, what it costs and a link. The person says yes on that page, not in the chat, unless they set a daily limit of credits in the app and the call fits in it. When they ask for such a thing, make the call at once to get the link, make all the calls of the request before you answer, tell them what each does and costs, and give one link: the page shows all that wait. When they write back with a yes, send the same calls again, unchanged, without asking whether they pressed: the server knows.",
  dialog: "A call that spends credits, publishes on Google, writes to other people or deletes makes the app show the person what it does and what it costs, with a button to accept. Make the call when it is what they asked for: that window is the question, so do not ask the same thing in the chat first. When they decline, nothing was done. When the window closes without an answer, the call answers confirmation_required with a link: give it to them, and send the same call again when they write back.",
};

const LIMITS: Partial<Record<AccountScope, string>> = {
  write: "change anything in the account",
  run: "spend credits or publish on Google",
};

export function limitsOf(context: AccountContext): string[] {
  const missing = ACCOUNT_SCOPES.filter((scope) => LIMITS[scope] && !scopesOf(context.key).includes(scope)).map((scope) => LIMITS[scope]);
  return missing.length ? [`The person connected this assistant without permission to ${missing.join(" or to ")}. When they ask for that, say that this connection has no permission for it, and that they can connect again and allow it, or do it in the app. A search does not find those tools.`] : [];
}
