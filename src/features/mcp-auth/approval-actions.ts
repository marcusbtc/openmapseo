"use server";

import { redirect } from "next/navigation";

import { decide } from "@/features/account-api/agent-set/approval-request";
import { APPROVAL_PATH } from "@/platform/auth/agents/paths";

import { signedInPerson } from "./person";

const MAX_IDS = 50;

async function answer(form: FormData, approved: boolean): Promise<never> {
  const id = String(form.get("id") ?? "").slice(0, 64);
  const person = await signedInPerson();
  if (!person?.mayConnect) redirect(`${APPROVAL_PATH}?${new URLSearchParams({ id })}`);
  const ids = form.getAll("ids").slice(0, MAX_IDS).map((value) => String(value).slice(0, 64));
  const count = await decide(person.accountId, person.userId, ids, approved);
  redirect(`${APPROVAL_PATH}?${new URLSearchParams({ id, done: count ? (approved ? "approved" : "declined") : "none" })}`);
}

export async function approveRequests(form: FormData): Promise<void> {
  await answer(form, true);
}

export async function declineRequests(form: FormData): Promise<void> {
  await answer(form, false);
}
