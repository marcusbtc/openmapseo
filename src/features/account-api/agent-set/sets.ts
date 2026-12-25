import "server-only";

import type { z } from "zod";

import { MCP_INSTRUCTIONS } from "@/features/mcp-auth/instructions";

import type { AccountAction, AccountContext } from "../action";
import { ACCOUNT_ACTIONS, actionByName, usableActions } from "../tools";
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
  "Open Map SEO: local SEO and Google Business Profile. list_locations has the numbers of every location in one call. profile_id takes the name of the business or its id; without it a tool works on the main location. When list_locations is empty, the person has not connected Google yet: search connect google with find_tools, run connect_google_business and give the person its url, then check get_google_connection until connected is true. Only the everyday tools are listed. For anything else call find_tools. Before a call that spends credits, tell the person what it costs (get_credits has the balance and the prices) and wait for a yes, unless they already approved it. The same goes for a call that publishes on Google. Send idempotency_key on those to retry without paying twice. A failed call returns isError with the text code: message.";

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

async function usablePool(context: AccountContext): Promise<AccountAction[]> {
  const allowed = new Set((await usableActions(context, [...ACCOUNT_ACTIONS, suggestReplies])).map((action) => action.name));
  return POOL.filter((action) => allowed.has(action.name));
}

const unlisted = async (context: AccountContext) => (await usablePool(context)).filter((action) => !EVERYDAY.includes(action.name));
const SEARCH = [findToolsAction(unlisted, OTHERS), useReadToolAction, useToolAction];
const SMALL_SET = new Map([...POOL, ...SEARCH].map((action) => [action.name, action]));

const EVERYDAY_TOOLS: AgentSet = {
  instructions: INSTRUCTIONS,
  async listed(context) {
    const usable = await usablePool(context);
    return [...EVERYDAY.flatMap((name) => usable.find((action) => action.name === name) ?? []), ...SEARCH];
  },
  named: (name) => SMALL_SET.get(name),
  prepared: withProfileId,
};

export const EVERYDAY_SET = "best";

export const agentSet = (name: string | null): AgentSet => (name === EVERYDAY_SET ? EVERYDAY_TOOLS : EVERY_TOOL);

type Call = { action: AccountAction; args: Arguments } | { refused: string } | null;

export function innerCall(set: AgentSet, name: string, args: Arguments): Call {
  const action = set.named(name);
  if (!action) return null;
  if (action !== useToolAction && action !== useReadToolAction) return { action, args };
  const wanted = String(args.name ?? "");
  const inner = SEARCH.some((tool) => tool.name === wanted) ? undefined : set.named(wanted);
  if (!inner) return { refused: `No tool is named "${wanted}". Take the name from ${FIND_TOOLS}.` };
  if (name === USE_READ_TOOL && inner.method !== "GET") return { refused: `${inner.name} changes something. Run it with ${USE_TOOL}.` };
  return { action: inner, args: (args.arguments ?? {}) as Arguments };
}
