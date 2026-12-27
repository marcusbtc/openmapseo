"use server";

import { readEditableFields } from "@/features/profile-edit/service";
import { isWritingLanguage } from "@/features/posts/ai-writer";
import { can, sees } from "@/platform/auth/roles";
import { currentScope } from "@/features/team/scope";
import { currentLanguage } from "@/platform/i18n/server";

import { descriptionLanguageOf, NOTES_MAX } from "./model";
import { writeDescriptionOptions, type DescriptionFailure } from "./service";

export type WriteDescriptionAnswer = { ok: true; options: string[]; charged: number; language: string } | { ok: false; code: DescriptionFailure | "role" | "notes_long" | "key" };

export async function writeDescriptionAction(profileId: string, notes: string, language: string, key: string): Promise<WriteDescriptionAnswer> {
  const scope = await currentScope();
  if (!scope || !can(scope.role, "escrever")) return { ok: false, code: "role" };
  if (typeof profileId !== "string" || !sees(scope.profiles, profileId)) return { ok: false, code: "no_profile" };
  if (typeof key !== "string" || !/^[\w-]{8,80}$/.test(key)) return { ok: false, code: "key" };
  const note = typeof notes === "string" ? notes.trim() : "";
  if ([...note].length > NOTES_MAX) return { ok: false, code: "notes_long" };
  const chosen = isWritingLanguage(language) ? language : descriptionLanguageOf(await regionOf(scope.accountId, profileId), await currentLanguage());
  const done = await writeDescriptionOptions(scope.accountId, profileId, { notes: note, language: chosen }, key);
  return done.ok ? { ...done, language: chosen } : { ok: false, code: done.error };
}

async function regionOf(accountId: string, profileId: string): Promise<string | null> {
  const read = await readEditableFields(accountId, profileId).catch(() => null);
  return read?.ok ? read.regionCode : null;
}
