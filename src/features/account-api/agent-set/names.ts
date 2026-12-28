import "server-only";

import { db } from "@/platform/db/db";

import type { AccountContext } from "../action";
import { AccountApiError } from "../failures";
import { keyOwner } from "../owner";

const NAMES_SHOWN = 15;

type Named = { id: string; name: string; city: string | null };

export const plainText = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

const LINKING_WORDS = new Set(["de", "do", "da", "dos", "das", "del", "la", "el", "e", "y", "em", "en", "no", "na", "in", "of", "the", "and"]);

export function inPlace(profile: { name: string; city: string | null }, wanted: string): boolean {
  const place = plainText(`${profile.name} ${profile.city ?? ""}`);
  return plainText(wanted).split(/[\s,]+/).filter((word) => !LINKING_WORDS.has(word)).every((word) => place.includes(word));
}

function matching(profiles: Named[], wanted: string): Named[] {
  const exact = profiles.filter((profile) => profile.id === wanted || plainText(profile.name) === plainText(wanted));
  if (exact.length) return exact;
  return profiles.filter((profile) => inPlace(profile, wanted));
}

export async function profileNamed(context: AccountContext, wanted: string): Promise<string> {
  const visible = (await keyOwner(context))?.profiles;
  const profiles = await db.googleProfile.findMany({ where: { accountId: context.accountId, active: true, ...(visible ? { id: { in: visible } } : {}) }, select: { id: true, name: true, city: true } });
  const found = matching(profiles, wanted);
  if (found.length === 1) return found[0]!.id;
  const listed = found.length ? found : profiles;
  const names = listed.slice(0, NAMES_SHOWN).map((profile) => `${[profile.name, profile.city].filter(Boolean).join(", ")} (${profile.id})`).join("; ");
  const more = listed.length > NAMES_SHOWN ? ` and ${listed.length - NAMES_SHOWN} more: search them with query in list_locations` : "";
  throw new AccountApiError(404, "which_business", `${found.length ? "Several businesses match" : "No business matches"} "${wanted}". Send the name with the city, or the id, of one of: ${names}${more}. When the person did not say which one, ask them.`);
}

export async function withProfileId(context: AccountContext, { confirm: _, ...args }: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (typeof args.profile_id === "string") return { ...args, profile_id: await profileNamed(context, args.profile_id) };
  if (!Array.isArray(args.profile_ids)) return args;
  return { ...args, profile_ids: await Promise.all(args.profile_ids.map((wanted) => profileNamed(context, String(wanted)))) };
}
