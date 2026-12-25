import "server-only";

import { z } from "zod";

import { db } from "@/platform/db/db";

import { defineAction, type AccountAction } from "../action";
import { AccountApiError } from "../failures";
import { actionByName } from "../tools";
import { plainText as plain, profileNamed } from "./names";
import { approveBrief, gridBriefAction, locationsBrief, reviewsBrief } from "./brief-tools";

const business = z.string().min(1).max(200).describe("Name of the business, or part of it, or its id.");
const showBusinesses = defineAction({ ...locationsBrief, name: "show_businesses" });

const explainMap = defineAction({
  ...gridBriefAction,
  name: "explain_map",
  description: `The latest rank map of a business for a keyword and what changed since the one before. ${gridBriefAction.description}`,
  input: z.object({ business, keyword: z.string().max(80).optional().describe("Leave it out for the newest map."), detail: z.enum(["summary", "full"]).default("summary") }),
  output: gridBriefAction.output as z.ZodObject,
  async run(context, args) {
    const profileId = await profileNamed(context.accountId, String(args.business));
    const readings = await db.gridReading.findMany({ where: { accountId: context.accountId, profileId, source: "real" }, orderBy: { readAt: "desc" }, select: { id: true, keyword: true } });
    const reading = readings.find((item) => typeof args.keyword !== "string" || plain(item.keyword) === plain(args.keyword));
    if (!reading) throw new AccountApiError(404, "no_map", `No map for that keyword. Measured keywords: ${[...new Set(readings.map((item) => item.keyword))].join(", ") || "none"}. run_grid measures a new one and spends credits.`);
    return (await gridBriefAction.run(context, { id: reading.id, detail: args.detail })) as Record<string, unknown>;
  },
});

const withBusiness = (action: AccountAction, name: string, optional: boolean) =>
  defineAction({
    ...action,
    name,
    input: action.input.omit({ profile_id: true }).extend({ business: optional ? business.optional() : business }),
    output: action.output as z.ZodObject,
    async run(context, { business: wanted, ...args }) {
      return (await action.run(context, { ...args, ...(typeof wanted === "string" ? { profile_id: await profileNamed(context.accountId, wanted) } : {}) })) as Record<string, unknown>;
    },
  });

const base = (name: string) => actionByName(name)!;

export const JOB_ACTIONS: AccountAction[] = [
  showBusinesses,
  explainMap,
  withBusiness(base("get_competitors"), "compare_rivals", false),
  withBusiness(reviewsBrief, "show_reviews", true),
  defineAction({ ...approveBrief, name: "publish_replies", output: approveBrief.output as z.ZodObject, run: async (context, args) => (await approveBrief.run(context, args)) as Record<string, unknown> }),
  withBusiness(base("build_report"), "build_client_report", false),
];
