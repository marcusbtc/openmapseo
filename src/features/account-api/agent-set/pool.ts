import "server-only";

import type { z } from "zod";

import type { AccountAction, AccountContext } from "../action";
import { ACCOUNT_ACTIONS, usableActions } from "../tools";
import { BRIEF_ACTIONS } from "./brief-tools";
import { suggestReplies } from "./suggest-replies";

const NAME_OR_ID = "Name of the business, or its id. Omit for the main location of the account.";
const PROFILE_FIELD: Record<string, string> = {
  list_reviews: "Only reviews of this business: its name or its id. Omit for every location.",
  get_grid: "Instead of id: the name of the business, or its id, for its newest grid.",
};

function takesName(action: AccountAction): AccountAction {
  const field = (action.input.shape as Record<string, z.ZodType>).profile_id;
  return field ? { ...action, input: action.input.extend({ profile_id: field.describe(PROFILE_FIELD[action.name] ?? NAME_OR_ID) }).strict() } : action;
}

function withoutQrImage(action: AccountAction): AccountAction {
  const { shape } = action.output as z.ZodObject;
  if (!shape || !("qrSvg" in shape && "qrPngDataUrl" in shape)) return action;
  const description = action.description.replace(/, (with|and) a QR code of it,?/, "").replace(/ or the QR( code)?/, "");
  return { ...action, description, image: undefined, output: (action.output as z.ZodObject).omit({ qrSvg: true, qrPngDataUrl: true }) };
}

export const POOL = [...ACCOUNT_ACTIONS.map((action) => withoutQrImage(takesName(BRIEF_ACTIONS.find((brief) => brief.name === action.name) ?? action))), suggestReplies];

export async function usableIn(pool: readonly AccountAction[], context: AccountContext): Promise<AccountAction[]> {
  const allowed = new Set((await usableActions(context, [...ACCOUNT_ACTIONS, suggestReplies])).map((action) => action.name));
  return pool.filter((action) => allowed.has(action.name));
}
