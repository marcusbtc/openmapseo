"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { authServer } from "@/platform/auth/server";

import { signedInPerson } from "./person";

async function decide(form: FormData, approve: boolean): Promise<never> {
  const query = String(form.get("oauth_query") ?? "");
  const person = await signedInPerson();
  if (!person) redirect("/login");
  const result = await authServer()
    .api.oauth2Consent({ body: { accept: approve && person.mayConnect, oauth_query: query }, headers: await headers() })
    .catch(() => null);
  redirect(result?.url ?? "/oauth/consent");
}

export async function approveAgent(form: FormData): Promise<void> {
  await decide(form, true);
}

export async function declineAgent(form: FormData): Promise<void> {
  await decide(form, false);
}
