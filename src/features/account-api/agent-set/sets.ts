import "server-only";

import type { z } from "zod";

import type { AccountAction, AccountContext } from "../action";
import { ACCOUNT_ACTIONS, usableActions } from "../tools";
import { accountBrief, BRIEF_ACTIONS } from "./brief-tools";
import { findToolsAction, USE_READ_TOOL, USE_TOOL, useReadToolAction, useToolAction } from "./find-tools";
import { JOB_ACTIONS } from "./job-tools";
import { withProfileId } from "./names";
import { suggestReplies } from "./suggest-replies";

export type AgentSet = { instructions: string | null; listed: (context: AccountContext) => Promise<AccountAction[]>; named: (name: string) => AccountAction | undefined; prepared: (context: AccountContext, args: Record<string, unknown>) => Promise<Record<string, unknown>> };

const asSent: AgentSet["prepared"] = async (_, args) => args;

const CORE = [
  "list_locations", "list_profiles", "get_credits", "list_grids", "get_grid", "run_grid", "get_competitors", "list_reviews", "approve_review_replies_bulk", "get_health",
  "get_profile_recommendations", "list_posts", "create_post_draft", "schedule_post", "build_report", "list_campaigns", "create_campaign", "list_alerts",
];

const OTHERS = "The other tools cover: keywords and search volume, site audit, backlinks, citations, AI visibility, the Google listing (hours, services, photos), campaigns, alerts, automatic replies, clients and their panel, share links, CSV exports, team, webhooks, credits and billing.";

const RULES =
  "Before a call that spends credits, tell the person what it costs (get_credits has the balance and the prices) and wait for a yes, unless they already approved it. The same goes for a call that publishes on Google. Send idempotency_key on those to retry without paying twice. A failed call returns isError with the text code: message.";

const START_CORE = `Open Map SEO: local SEO and Google Business Profile. list_locations has the ids and the numbers of every location; tools work on the main one unless profile_id is sent. Only the everyday tools are listed. For anything else call find_tools. ${RULES}`;
const START_JOBS = `Open Map SEO: local SEO and Google Business Profile. Each listed tool does a whole job and takes the name of the business. For anything else call find_tools. ${RULES}`;

const START_BEST = `Open Map SEO: local SEO and Google Business Profile. list_locations has the numbers of every location in one call. profile_id takes the name of the business or its id; without it a tool works on the main location. Only the everyday tools are listed. For anything else call find_tools. ${RULES}`;

const NAME_OR_ID = "Name of the business, or its id. Omit for the main location of the account.";

const FILTERED: Record<string, string> = {
  list_reviews: "Only reviews of this business: its name or its id. Omit for every location.",
  get_grid: "Instead of id: the name of the business, or its id, for its newest grid.",
};

function byName(action: AccountAction): AccountAction {
  const field = (action.input.shape as Record<string, z.ZodType>).profile_id;
  return field ? { ...action, input: action.input.extend({ profile_id: field.describe(FILTERED[action.name] ?? NAME_OR_ID) }).strict() } : action;
}

const replaced = (actions: readonly AccountAction[], changes: readonly AccountAction[]) => actions.map((action) => changes.find((change) => change.name === action.name) ?? action);

function small(pool: readonly AccountAction[], names: readonly string[], instructions: string): AgentSet {
  const usable = async (context: AccountContext) => {
    const allowed = new Set((await usableActions(context)).map((action) => action.name));
    return pool.filter((action) => allowed.has(action.name) || !ACCOUNT_ACTIONS.some((known) => known.name === action.name));
  };
  const hidden = async (context: AccountContext) => (await usable(context)).filter((action) => !names.includes(action.name));
  const search = [findToolsAction(hidden, OTHERS), useReadToolAction, useToolAction];
  const all = [...pool, ...search];
  return {
    instructions,
    async listed(context) {
      const open = await usable(context);
      return [...names.flatMap((name) => open.find((action) => action.name === name) ?? []), ...search];
    },
    named: (name) => all.find((action) => action.name === name),
    prepared: asSent,
  };
}

const WITH_BRIEF = replaced(ACCOUNT_ACTIONS, BRIEF_ACTIONS);

function every(pool: readonly AccountAction[]): AgentSet {
  return {
    instructions: null,
    async listed(context) {
      const allowed = new Set((await usableActions(context)).map((action) => action.name));
      return pool.filter((action) => allowed.has(action.name));
    },
    named: (name) => pool.find((action) => action.name === name),
    prepared: asSent,
  };
}

const BEST_POOL = [...WITH_BRIEF.map(byName), suggestReplies];
const BEST_NAMES = [...CORE.filter((name) => name !== "list_profiles"), suggestReplies.name];

const SETS: Record<string, AgentSet> = {
  core: small(replaced(ACCOUNT_ACTIONS, [accountBrief]), CORE, START_CORE),
  data: every(WITH_BRIEF),
  jobs: small([...WITH_BRIEF, ...JOB_ACTIONS], JOB_ACTIONS.map((action) => action.name), START_JOBS),
  best: { ...small(BEST_POOL, BEST_NAMES, START_BEST), prepared: (context, args) => withProfileId(context.accountId, args) },
};

export const agentSet = (name: string | null): AgentSet => (name === null ? undefined : SETS[name]) ?? every(ACCOUNT_ACTIONS);

export function innerCall(set: AgentSet, name: string, args: Record<string, unknown>): { action: AccountAction | undefined; args: Record<string, unknown>; refused?: string } {
  if (name !== USE_TOOL && name !== USE_READ_TOOL) return { action: set.named(name), args };
  const action = set.named(String(args.name ?? ""));
  const inner = (args.arguments ?? {}) as Record<string, unknown>;
  if (action && name === USE_READ_TOOL && action.method !== "GET") return { action, args: inner, refused: `${action.name} changes something. Run it with ${USE_TOOL}.` };
  return { action, args: inner };
}
