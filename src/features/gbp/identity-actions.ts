"use server";

import { revalidatePath } from "next/cache";

import { connectProfile, type ConnectResult } from "@/features/gbp/record";
import { requireUser } from "@/platform/auth/session";

export async function connectProfileAction(name: string, city: string, link: string): Promise<ConnectResult> {
  const user = await requireUser();
  const result = await connectProfile(user.accountId, { nome: name, cidade: city, link });
  if (result.ok) revalidatePath("/app/profile");
  return result;
}
