"use server";

import { revalidatePath } from "next/cache";

import { saveChoice } from "@/features/businesses/scoped-business";
import { connectProfile } from "@/features/gbp/charges";
import type { ConnectResult } from "@/features/gbp/record";
import { requirePermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";

export async function connectProfileAction(name: string, city: string, link: string): Promise<ConnectResult> {
  const user = await requireUser();
  await requirePermission("gerirConta");
  const result = await connectProfile(user.accountId, { nome: name, cidade: city, link }, { makeMain: false });
  if (result.ok) {
    await saveChoice(user.id, result.profile.id);
    revalidatePath("/app", "layout");
  }
  return result;
}
