import "server-only";

import type { z } from "zod";

import { MCP_INSTRUCTIONS } from "@/features/mcp-auth/instructions";

import type { AccountAction, AccountContext } from "../action";
import { ACCOUNT_ACTIONS, actionByName, usableActions } from "../tools";
import { withApproval, type ApprovalWay } from "./approval";
import { BRIEF_ACTIONS } from "./brief-tools";
import { FIND_TOOLS, findToolsAction, USE_READ_TOOL, USE_TOOL, useReadToolAction, useToolAction } from "./find-tools";
import { withProfileId } from "./names";
import { suggestReplies } from "./suggest-replies";

type Arguments = Record<string, unknown>;

export type AgentSet = {
  instructions: string;
  listed: (context: AccountContext) => Promise<AccountAction[]>;
  named: (name: string) => AccountAction | undefined;
  prepared: (context: AccountContext, args: Arguments) => Promise<Arguments>;
};

const EVERYDAY = [
  "list_locations", "get_credits", "list_grids", "get_grid", "run_grid", "get_competitors", "list_reviews", "approve_review_replies_bulk", "get_health",
  "get_profile_recommendations", "list_posts", "create_post_draft", "schedule_post", "build_report", "list_campaigns", "create_campaign", "list_alerts", suggestReplies.name,
];

const OTHERS =
  "The other tools cover: keywords and search volume, site audit, backlinks, citations, AI visibility, the Google listing (hours, services, photos), campaigns, alerts, automatic replies, clients and their panel, share links, CSV exports, team, webhooks and credits.";

const INSTRUCTIONS =
  "Open Map SEO: local SEO and Google Business Profile. list_locations has the numbers of every location in one call. profile_id takes the name of the business or its id; without it a tool works on the main location. When list_locations is empty, the person has not connected Google yet: search connect google with find_tools, run connect_google_business and give the person its url, then check get_google_connection until connected is true. Only the everyday tools are listed. For anything else call find_tools. Send idempotency_key on a call that spends or publishes to retry it without paying twice. A failed call returns isError with the text code: message.";

const APPROVAL: Record<ApprovalWay, string> = {
  code: "A call that spends credits, publishes on Google, writes to other people or deletes does nothing the first time: it answers confirmation_required with what it does, what it costs and a code. Tell the person that, wait for a yes, then send the same call with confirm_code. Skip the wait only when they already said yes to exactly that.",
  dialog: "A call that spends credits, publishes on Google, writes to other people or deletes makes the app show the person what it does and what it costs, with a button to accept. Make the call when it is what they asked for: that window is the question, so do not ask the same thing in the chat first. When they decline, nothing was done.",
};

const NAME_OR_ID = "Name of the business, or its id. Omit for the main location of the account.";
const PROFILE_FIELD: Record<string, string> = {
  list_reviews: "Only reviews of this business: its name or its id. Omit for every location.",
  get_grid: "Instead of id: the name of the business, or its id, for its newest grid.",
};

function takesName(action: AccountAction): AccountAction {
  const field = (action.input.shape as Record<string, z.ZodType>).profile_id;
  return field ? { ...action, input: action.input.extend({ profile_id: field.describe(PROFILE_FIELD[action.name] ?? NAME_OR_ID) }).strict() } : action;
}

const EVERY_TOOL: AgentSet = {
  instructions: MCP_INSTRUCTIONS,
  listed: (context) => usableActions(context),
  named: actionByName,
  prepared: async (_, args) => args,
};

const POOL = [...ACCOUNT_ACTIONS.map((action) => takesName(BRIEF_ACTIONS.find((brief) => brief.name === action.name) ?? action)), suggestReplies];

function everydaySet(way: ApprovalWay): AgentSet {
  const pool = POOL.map((action) => withApproval(action, way));
  const usable = async (context: AccountContext) => {
    const allowed = new Set((await usableActions(context, [...ACCOUNT_ACTIONS, suggestReplies])).map((action) => action.name));
    return pool.filter((action) => allowed.has(action.name));
  };
  const search = [findToolsAction(async (context) => (await usable(context)).filter((action) => !EVERYDAY.includes(action.name)), OTHERS), useReadToolAction, useToolAction];
  const byName = new Map([...pool, ...search].map((action) => [action.name, action]));
  return {
    instructions: `${INSTRUCTIONS} ${APPROVAL[way]}`,
    async listed(context) {
      const allowed = await usable(context);
      return [...EVERYDAY.flatMap((name) => allowed.find((action) => action.name === name) ?? []), ...search];
    },
    named: (name) => byName.get(name),
    prepared: withProfileId,
  };
}

const EVERYDAY_SETS: Record<ApprovalWay, AgentSet> = { code: everydaySet("code"), dialog: everydaySet("dialog") };

export const EVERYDAY_SET = "best";

export const agentSet = (name: string | null, way: ApprovalWay): AgentSet => (name === EVERYDAY_SET ? EVERYDAY_SETS[way] : EVERY_TOOL);

type Call = { action: AccountAction; args: Arguments } | { refused: string } | null;

export function innerCall(set: AgentSet, name: string, args: Arguments): Call {
  const action = set.named(name);
  if (!action) return null;
  if (action !== useToolAction && action !== useReadToolAction) return { action, args };
  const wanted = String(args.name ?? "");
  const inner = [FIND_TOOLS, USE_TOOL, USE_READ_TOOL].includes(wanted) ? undefined : set.named(wanted);
  if (!inner) return { refused: `No tool is named "${wanted}". Take the name from ${FIND_TOOLS}.` };
  if (name === USE_READ_TOOL && inner.method !== "GET") return { refused: `${inner.name} changes something. Run it with ${USE_TOOL}.` };
  return { action: inner, args: (args.arguments ?? {}) as Arguments };
}
