"use server";

import { revalidatePath } from "next/cache";

import { writerAccount } from "@/platform/auth/app-session";
import { userIsAdmin } from "@/features/admin/admin-access";
import { saveSystem } from "@/features/admin/system";
import { saveGeneralConfig } from "@/platform/config";
import { db } from "@/platform/db/db";
import { serverTranslation } from "@/platform/i18n/server";

export type SettingsResult = { ok: boolean; message: string } | null;

export async function saveSystemAction(_: SettingsResult, form: FormData): Promise<SettingsResult> {
  const { accountId } = await writerAccount();
  const result = await saveSystem(Object.fromEntries(form), {
    isAdmin: userIsAdmin,
    renameAccount: async (name) => {
      await db.account.update({ where: { id: accountId }, data: { name } });
    },
    saveGeneralConfig,
  }, await serverTranslation("servidor.conta"));
  if (result.ok) revalidatePath("/app", "layout");
  return result;
}
