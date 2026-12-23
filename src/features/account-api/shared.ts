import "server-only";

import { randomUUID } from "node:crypto";

import { z } from "zod";

import { CENTER_REACH_KM } from "@/features/grid/grid-center";
import { mainBusinessId } from "@/features/businesses/main-id";
import { prisma } from "@/platform/db/prisma";

import type { AccountContext } from "./action";
import { failure, type Failed } from "./failures";
import { uuidFromKey } from "./idempotency";
import { requireKeyViewer } from "./owner";

export const idempotencyKey = z
  .string()
  .regex(/^[A-Za-z0-9_-]{8,64}$/)
  .optional()
  .describe("Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -.");

export const charge = { creditsCharged: z.number().describe("Credits taken by this call. 0 when the idempotency_key was already used."), repeated: z.boolean().describe("true when this idempotency_key was used before and nothing was charged.") };

export const profileId = z.string().min(1).max(64).optional().describe("Profile id from list_profiles. Omit for the account's main profile.");

export const profileRef = z.object({ id: z.string(), name: z.string() }).nullable().describe("The profile the answer is about. null when the account has no profile.");

export const isoDate = z.string().describe("ISO 8601 date and time, UTC.");

export const country = z.string().regex(/^[A-Za-z]{2}$/).describe("Two-letter country code, for example BR or US.");

export const gridCenterInput = z
  .object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) })
  .strict()
  .describe(`Centre of the grid, when it should not be the business: the pins are laid out around this point. It must be within ${CENTER_REACH_KM} km of the business, or the call fails with center_too_far and charges nothing. Leave it out to centre the grid on the business.`);

export const language = z.enum(["en", "pt-BR", "es"]).default("en").describe("Language for text sent to or read from Google.");

export const flag = z.union([z.boolean(), z.enum(["true", "false"])]).optional();

export const pageLimit = z.coerce.number().int().min(1).max(200).default(50);

export const pageOffset = z.coerce.number().int().min(0).max(100_000).default(0);

export const upper = (value: unknown) => String(value).toUpperCase();

export const iso = (date: Date) => date.toISOString();

export function isOn(value: unknown): boolean {
  return value === true || value === "true";
}

export function keyOf(args: Record<string, unknown>): string {
  return typeof args.idempotency_key === "string" ? args.idempotency_key : randomUUID();
}

export function leadSearchKey(args: Record<string, unknown>): string {
  return typeof args.idempotency_key === "string" ? uuidFromKey(args.idempotency_key) : randomUUID();
}

export function unwrap<R extends { ok: boolean }>(result: R): Extract<R, { ok: true }> {
  if (result.ok) return result as Extract<R, { ok: true }>;
  throw failure(result as unknown as Failed);
}

export function fail(codigo: string): never {
  throw failure({ ok: false, codigo });
}

export type AccountProfile = { id: string; name: string; city: string | null; address: string | null; site: string | null; placeId: string | null };

export async function accountProfile(accountId: string, id?: unknown): Promise<AccountProfile> {
  const profile = await prisma.googleProfile.findFirst({
    where: { accountId, active: true, ...(typeof id === "string" ? { id } : {}) },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { id: true, name: true, city: true, address: true, site: true, placeId: true },
  });
  if (!profile) throw failure({ ok: false, codigo: "sem_perfil" });
  return profile;
}

export async function profileIdOf(accountId: string, args: Record<string, unknown>): Promise<string | undefined> {
  return typeof args.profile_id === "string" ? (await accountProfile(accountId, args.profile_id)).id : undefined;
}

export async function profileOrMain(accountId: string, args: Record<string, unknown>): Promise<string | null> {
  return (await profileIdOf(accountId, args)) ?? mainBusinessId(accountId);
}

export const googleProfileId = z
  .string()
  .min(1)
  .max(64)
  .optional()
  .describe("Profile id from list_profiles. The call goes to the Google business the connection works on; a profile that is not that business answers 409 other_business, so the call never lands on another business.");

export async function checkGoogleProfile(accountId: string, args: Record<string, unknown>): Promise<void> {
  if (typeof args.profile_id !== "string") return;
  const profile = await prisma.googleProfile.findFirst({ where: { accountId, active: true, id: args.profile_id }, select: { googleLocation: true } });
  if (!profile) throw failure({ ok: false, codigo: "sem_perfil" });
  const connection = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { externalAccountId: true } });
  if (connection && profile.googleLocation !== connection.externalAccountId) throw failure({ ok: false, codigo: "outro_negocio" });
}

export const listingProfileId = z
  .string()
  .min(1)
  .max(64)
  .optional()
  .describe("Profile id from list_profiles. Omit it for the main profile. The call goes to the Google business linked to this profile; a profile with no Google link answers 409 no_google_link.");

export type LinkedBusiness = { id: string; name: string; googleLocation: string | null };

export async function linkedBusiness(context: AccountContext, args: Record<string, unknown>): Promise<LinkedBusiness> {
  const profile = await accountProfile(context.accountId, args.profile_id);
  await requireKeyViewer(context, profile.id);
  const row = await prisma.googleProfile.findFirst({ where: { id: profile.id, accountId: context.accountId }, select: { googleLocation: true } });
  return { id: profile.id, name: profile.name, googleLocation: row?.googleLocation ?? null };
}

type GoogleState = { tipo: "desconectado" } | { tipo: "caiu" } | { tipo: "conectado" } | { tipo: "erro"; codigo: string } | { tipo: string };

const CONNECTION: Record<string, ConnectionState> = { desconectado: "not_connected", caiu: "dropped", conectado: "connected" };

export function requireLink(state: GoogleState): void {
  if (state.tipo === "sem_vinculo") fail("sem_vinculo");
}

export const CONNECTION_STATES = ["not_connected", "dropped", "connected"] as const;
type ConnectionState = (typeof CONNECTION_STATES)[number];

export function googleConnection(state: GoogleState): ConnectionState {
  if (state.tipo === "erro" && "codigo" in state) throw failure({ ok: false, codigo: `g_${state.codigo}` });
  return CONNECTION[state.tipo] ?? "not_connected";
}

export function unwrapOffer<T>(result: { ok: true; items: T[] } | { ok: false; erro: string }): T[] {
  if (result.ok) return result.items;
  throw failure({ ok: false, codigo: result.erro });
}
