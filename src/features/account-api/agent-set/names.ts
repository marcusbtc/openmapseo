import "server-only";

import { db } from "@/platform/db/db";

import type { AccountContext } from "../action";
import { AccountApiError } from "../failures";
import { keyOwner } from "../owner";

export const plainText = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export async function profileNamed(context: AccountContext, wanted: string): Promise<string> {
  const visible = (await keyOwner(context))?.profiles;
  const profiles = await db.googleProfile.findMany({ where: { accountId: context.accountId, active: true, ...(visible ? { id: { in: visible } } : {}) }, select: { id: true, name: true } });
  const exact = profiles.filter((profile) => profile.id === wanted || plainText(profile.name) === plainText(wanted));
  const found = exact.length ? exact : profiles.filter((profile) => plainText(profile.name).includes(plainText(wanted)));
  if (found.length === 1) return found[0]!.id;
  const names = (found.length ? found : profiles).map((profile) => profile.name).join(", ");
  throw new AccountApiError(404, "which_business", `${found.length ? "Several businesses match" : "No business matches"} "${wanted}". Choose one of: ${names}.`);
}

export async function withProfileId(context: AccountContext, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  return typeof args.profile_id === "string" ? { ...args, profile_id: await profileNamed(context, args.profile_id) } : args;
}
