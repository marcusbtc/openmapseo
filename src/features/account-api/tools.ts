import "server-only";

import { z } from "zod";

import { MAIN_FIRST } from "@/features/businesses/main-id";
import { prisma } from "@/platform/db/prisma";
import { actionOpenWhileLocked, LOCKED_STEPS } from "@/platform/selling/account";

import { defineAction, type AccountAction, type AccountContext } from "./action";
import { AccountApiError } from "./failures";
import { inputErrorMessage } from "./input-errors";
import { keyPerson, refusal } from "./owner";
import { ACCOUNT_SELF_ACTIONS } from "./tools/account-tools";
import { AI_SCHEDULE_ACTIONS } from "./tools/ai-schedule-tools";
import { AI_VISIBILITY_ACTIONS } from "./tools/ai-visibility-tools";
import { ANALYSIS_ACTIONS } from "./tools/analysis-tools";
import { ASSIST_ACTIONS } from "./tools/assist-tools";
import { CAMPAIGN_ACTIONS } from "./tools/campaign-tools";
import { CATALOG_ACTIONS } from "./tools/catalog-tools";
import { CITATION_TRACKER_ACTIONS } from "./tools/citation-tracker-tools";
import { CITATION_ACTIONS } from "./tools/citation-tools";
import { CLIENT_ACTIONS } from "./tools/client-tools";
import { COMPETITOR_ACTIONS } from "./tools/competitor-tools";
import { CONNECTION_ACTIONS } from "./tools/connection-tools";
import { CONTENT_ACTIONS } from "./tools/content-tools";
import { CREDIT_ACTIONS } from "./tools/credit-tools";
import { DATA_FEED_ACTIONS } from "./tools/data-feed-tools";
import { DOMAIN_ACTIONS } from "./tools/domain-tools";
import { GOOGLE_POST_ACTIONS } from "./tools/google-post-tools";
import { GRID_ACTIONS } from "./tools/grid-tools";
import { HEALTH_ACTIONS } from "./tools/health-tools";
import { INSIGHTS_ACTIONS } from "./tools/insights-tools";
import { KEYWORD_ACTIONS } from "./tools/keyword-tools";
import { LEAD_ACTIONS } from "./tools/lead-tools";
import { LISTING_ACTIONS } from "./tools/listing-tools";
import { POST_ACTIONS } from "./tools/post-tools";
import { PROFILE_EDIT_ACTIONS } from "./tools/profile-edit-tools";
import { PROTECTION_ACTIONS } from "./tools/protection-tools";
import { PROFILE_ACTIONS } from "./tools/profile-tools";
import { QUESTION_ACTIONS } from "./tools/question-tools";
import { REPORT_ACTIONS } from "./tools/report-tools";
import { REVIEW_AUTO_REPLY_ACTIONS } from "./tools/review-auto-reply-tools";
import { REVIEW_ACTIONS } from "./tools/review-tools";
import { SCHEDULE_ACTIONS } from "./tools/schedule-tools";
import { SEARCH_ACTIONS } from "./tools/search-tools";
import { SETUP_ACTIONS } from "./tools/setup-tools";
import { SITE_CRAWL_ACTIONS } from "./tools/site-crawl-tools";
import { STARTER_PLAN_ACTIONS } from "./tools/starter-plan-tools";
import { PROFILE_BRAND_ACTIONS } from "./tools/profile-brand-tools";
import { TEAM_ACTIONS } from "./tools/team-tools";
import { ACCOUNT_SCOPES, scopesOf } from "@/platform/auth/agents/account-scopes";
import { GOOGLE_CONNECT_ACTIONS } from "./tools/google-connect-tools";
import { GRID_CENTER_ACTIONS } from "./tools/grid-center-tools";
import { THEME_ACTIONS } from "./tools/theme-tools";
import { WEBHOOK_ACTIONS } from "./tools/webhook-tools";

export { AccountApiError };
export type { AccountAction, AccountContext };

type AccountKey = AccountContext["key"];

export function canUse(key: AccountKey, action: AccountAction): boolean {
  return action.scope === "any" || scopesOf(key).includes(action.scope);
}

export async function usableActions(context: AccountContext, actions: readonly AccountAction[] = ACCOUNT_ACTIONS): Promise<AccountAction[]> {
  const person = await keyPerson(context);
  return actions.filter((action) => canUse(context.key, action) && !refusal(person, action.permission));
}

const getAccount = defineAction({
  name: "get_account",
  description: "Account name, this key's name and scopes, whether the account is locked, what to do next, and the list of actions the key can reach now. Start here.",
  scope: "any",
  method: "GET",
  path: "/",
  input: z.object({}),
  output: z.object({
    account: z.string().nullable().describe("Account name."),
    key: z.object({ name: z.string(), scopes: z.array(z.enum(ACCOUNT_SCOPES)) }),
    locked: z.boolean().describe("true while only the actions listed work. nextSteps says how to open the account."),
    nextSteps: z.array(z.string()).describe("What to do now. Empty when the account is open."),
    actions: z.array(z.object({ name: z.string(), method: z.enum(["GET", "POST"]), path: z.string().describe("Path under /api/account/v1."), description: z.string() })),
  }),
  async run(context) {
    const { accountId, key, locked } = context;
    const [account, usable] = await Promise.all([prisma.account.findUnique({ where: { id: accountId }, select: { name: true } }), usableActions(context)]);
    return {
      account: account?.name ?? null,
      key: { name: key.name, scopes: scopesOf(key) },
      locked,
      nextSteps: locked ? [...LOCKED_STEPS] : [],
      actions: usable.filter((action) => !locked || actionOpenWhileLocked(action.name)).map(({ name, method, path, description }) => ({ name, method, path, description })),
    };
  },
});

const listProfiles = defineAction({
  name: "list_profiles",
  description: "Google Business Profiles linked to this account, with rating and review count. The one marked main is used when an action is called without profile_id.",
  scope: "read",
  path: "/profiles",
  input: z.object({}),
  output: z.object({
    profiles: z.array(
      z.object({
        id: z.string().describe("Pass it as profile_id."),
        name: z.string(),
        city: z.string().nullable(),
        category: z.string().nullable(),
        rating: z.number().nullable(),
        reviewCount: z.number().nullable(),
        main: z.boolean().describe("true for the profile used when profile_id is omitted."),
      }),
    ),
  }),
  async run({ accountId }) {
    const profiles = await prisma.googleProfile.findMany({
      where: { accountId, active: true },
      orderBy: MAIN_FIRST,
      select: { id: true, name: true, city: true, category: true, ratingHundredths: true, reviewCount: true },
    });
    return {
      profiles: profiles.map((profile, index) => ({
        id: profile.id,
        name: profile.name,
        city: profile.city,
        category: profile.category,
        rating: profile.ratingHundredths === null ? null : profile.ratingHundredths / 100,
        reviewCount: profile.reviewCount,
        main: index === 0,
      })),
    };
  },
});

export const ACCOUNT_ACTIONS: AccountAction[] = [
  getAccount,
  listProfiles,
  ...GOOGLE_CONNECT_ACTIONS,
  ...PROFILE_ACTIONS,
  ...INSIGHTS_ACTIONS,
  ...CREDIT_ACTIONS,
  ...GRID_ACTIONS,
  ...HEALTH_ACTIONS,
  ...COMPETITOR_ACTIONS,
  ...CITATION_ACTIONS,
  ...LEAD_ACTIONS,
  ...GRID_CENTER_ACTIONS,
  ...CAMPAIGN_ACTIONS,
  ...SEARCH_ACTIONS,
  ...DOMAIN_ACTIONS,
  ...QUESTION_ACTIONS,
  ...AI_SCHEDULE_ACTIONS,
  ...AI_VISIBILITY_ACTIONS,
  ...ANALYSIS_ACTIONS,
  ...SITE_CRAWL_ACTIONS,
  ...CITATION_TRACKER_ACTIONS,
  ...DATA_FEED_ACTIONS,
  ...REVIEW_ACTIONS,
  ...REVIEW_AUTO_REPLY_ACTIONS,
  ...THEME_ACTIONS,
  ...POST_ACTIONS,
  ...GOOGLE_POST_ACTIONS,
  ...REPORT_ACTIONS,
  ...CLIENT_ACTIONS,
  ...CATALOG_ACTIONS,
  ...SETUP_ACTIONS,
  ...STARTER_PLAN_ACTIONS,
  ...LISTING_ACTIONS,
  ...PROTECTION_ACTIONS,
  ...PROFILE_EDIT_ACTIONS,
  ...ASSIST_ACTIONS,
  ...KEYWORD_ACTIONS,
  ...CONTENT_ACTIONS,
  ...SCHEDULE_ACTIONS,
  ...CONNECTION_ACTIONS,
  ...TEAM_ACTIONS,
  ...PROFILE_BRAND_ACTIONS,
  ...WEBHOOK_ACTIONS,
  ...ACCOUNT_SELF_ACTIONS,
];

export function actionByName(name: string): AccountAction | undefined {
  return ACCOUNT_ACTIONS.find((action) => action.name === name);
}

function matchPath(template: string, parts: string[]): Record<string, string> | null {
  const segments = template.split("/").filter(Boolean);
  if (segments.length !== parts.length) return null;
  const params: Record<string, string> = {};
  for (const [index, segment] of segments.entries()) {
    const paramValue = /^\{(\w+)\}$/.exec(segment);
    if (paramValue) params[paramValue[1]!] = decodeURIComponent(parts[index]!);
    else if (segment !== parts[index]) return null;
  }
  return params;
}

export function actionForRoute(method: string, parts: string[]): { action: AccountAction; params: Record<string, string> } | null {
  for (const action of ACCOUNT_ACTIONS) {
    if (action.method !== method) continue;
    const params = matchPath(action.path, parts);
    if (params) return { action, params };
  }
  return null;
}

export function methodsForRoute(parts: string[]): Array<"GET" | "POST"> {
  return [...new Set(ACCOUNT_ACTIONS.filter((action) => matchPath(action.path, parts)).map((action) => action.method))];
}

export function parseInput(action: AccountAction, raw: unknown): Record<string, unknown> {
  const parsed = action.input.safeParse(raw ?? {});
  if (parsed.success) return parsed.data as Record<string, unknown>;
  const issue = parsed.error.issues.find((candidate) => candidate.code === "unrecognized_keys") ?? parsed.error.issues[0];
  if (issue?.code === "unrecognized_keys") {
    throw new AccountApiError(400, "invalid_params", `${issue.keys[0]}: Unknown field. ${action.name} accepts ${Object.keys(action.input.shape).join(", ") || "no input"}.`);
  }
  throw new AccountApiError(400, "invalid_params", inputErrorMessage(issue, raw ?? {}));
}

function sameSchema(items: unknown[]): boolean {
  return items.every((item) => JSON.stringify(item) === JSON.stringify(items[0]));
}

function portableTuples(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(portableTuples);
  if (!node || typeof node !== "object") return node;
  const { prefixItems, items, ...rest } = node as Record<string, unknown>;
  const portable = Object.fromEntries(Object.entries(rest).map(([key, value]) => [key, portableTuples(value)]));
  if (!Array.isArray(prefixItems)) return items === undefined ? portable : { ...portable, items: portableTuples(items) };
  const tuple = prefixItems.map(portableTuples);
  const closed = items === false || items === undefined;
  const members = closed ? tuple : [...tuple, portableTuples(items)];
  return { ...portable, items: sameSchema(members) ? members[0] : { anyOf: members }, minItems: tuple.length, ...(closed ? { maxItems: tuple.length } : {}) };
}

function jsonSchema(schema: z.ZodType, io: "input" | "output"): Record<string, unknown> {
  const converted = portableTuples(z.toJSONSchema(schema, { io })) as Record<string, unknown>;
  delete converted.$schema;
  return converted;
}

function oncePerAction(schemaOf: (action: AccountAction) => Record<string, unknown>) {
  const known = new WeakMap<AccountAction, Record<string, unknown>>();
  return (action: AccountAction): Record<string, unknown> => {
    const schema = known.get(action) ?? schemaOf(action);
    known.set(action, schema);
    return schema;
  };
}

export const inputJsonSchema = oncePerAction((action) => jsonSchema(action.input, "input"));
export const outputJsonSchema = oncePerAction((action) => jsonSchema(action.output, "output"));
