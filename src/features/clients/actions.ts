"use server";

import { revalidatePath } from "next/cache";

import { hasPermission } from "@/features/team/scope";
import { requireUser } from "@/platform/auth/session";
import { publicUrl } from "@/platform/config";

import { panelLink } from "./links";
import { createClient, deleteClient, revokeClient, shareClient, updateClient } from "./store";

export type ClientActionError = "name" | "locations" | "missing" | "role";

export type ClientFormResult = { ok: true } | { ok: false; code: ClientActionError };

export type ClientLinkResult = { ok: true; url: string | null } | { ok: false; code: ClientActionError };

const PATH = "/app/clients";

async function manager(): Promise<{ accountId: string } | null> {
  const user = await requireUser();
  return (await hasPermission("gerirConta")) ? { accountId: user.accountId } : null;
}

function formInput(form: FormData) {
  return { name: form.get("name"), profileIds: form.getAll("profiles").map(String) };
}

export async function createClientAction(_: ClientFormResult | null, form: FormData): Promise<ClientFormResult> {
  const owner = await manager();
  if (!owner) return { ok: false, code: "role" };
  const saved = await createClient(owner.accountId, formInput(form));
  if (!saved.ok) return saved;
  revalidatePath(PATH);
  return { ok: true };
}

export async function updateClientAction(_: ClientFormResult | null, form: FormData): Promise<ClientFormResult> {
  const owner = await manager();
  if (!owner) return { ok: false, code: "role" };
  const saved = await updateClient(owner.accountId, String(form.get("id") ?? ""), formInput(form));
  if (!saved.ok) return saved;
  revalidatePath(PATH);
  return { ok: true };
}

export async function deleteClientAction(id: string): Promise<ClientFormResult> {
  const owner = await manager();
  if (!owner) return { ok: false, code: "role" };
  if (!(await deleteClient(owner.accountId, String(id)))) return { ok: false, code: "missing" };
  revalidatePath(PATH);
  return { ok: true };
}

export async function shareClientAction(id: string): Promise<ClientLinkResult> {
  const owner = await manager();
  if (!owner) return { ok: false, code: "role" };
  const token = await shareClient(owner.accountId, String(id));
  if (!token) return { ok: false, code: "missing" };
  revalidatePath(PATH);
  return { ok: true, url: panelLink(await publicUrl(), token) };
}

export async function revokeClientAction(id: string): Promise<ClientLinkResult> {
  const owner = await manager();
  if (!owner) return { ok: false, code: "role" };
  if (!(await revokeClient(owner.accountId, String(id)))) return { ok: false, code: "missing" };
  revalidatePath(PATH);
  return { ok: true, url: null };
}
