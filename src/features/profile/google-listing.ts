import "server-only";

import { storeList, readOffers } from "@/features/offers/store";
import { ITEMS_MAX } from "@/features/offers/model";
import { prisma } from "@/platform/db/prisma";
import { withConnection } from "@/platform/google-connection/connection";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { ConnectionError, isTokenFailure, type Connection } from "@/platform/google-connection/types";
import { systemSecret } from "@/platform/crypto/secret";

import { isOnGoogle, mergeServices, type EditError, type GoogleListing, type GoogleService } from "@/platform/google-business/listing";
import { listingClient, GoogleListingError, prepareEdit, saveConfirmed, type ListingClient, type ListingErrorCode, type ListingPreview, type ListingTarget } from "@/platform/google-business/listing-api";
import { listingApproval } from "./listing-saved";

const NETWORK = "GOOGLE_BUSINESS" as const;

export type ListingBusiness = { id: string; name: string; googleLocation: string | null };

export type ListingState =
  | { tipo: "desconectado"; oauth: boolean }
  | { tipo: "sem_vinculo"; oauth: boolean; local: string }
  | { tipo: "caiu"; oauth: boolean; local: string }
  | { tipo: "conectado"; local: string; listing: GoogleListing }
  | { tipo: "erro"; oauth: boolean; local: string; codigo: ListingErrorCode };

export type ListingConnection = { type: "desconectado" | "caiu" | "conectado"; oauth: boolean; local: string | null };

export type BusinessRefusal = "sem_vinculo" | "outro_vinculo";

export type ListingResult = { ok: true; listing: GoogleListing } | { ok: false; error: EditError | ListingErrorCode | "confirmar" | BusinessRefusal; detail?: string | null };

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof GoogleListingError && e.code === "token");

function client(con: Connection, language: string, location: string): ListingClient {
  return listingClient({ token: con.token, local: location, language });
}

function targetOf(business: ListingBusiness): ListingTarget | null {
  return business.googleLocation ? { profileId: business.id, location: business.googleLocation } : null;
}

function readOn<T>(accountId: string, location: string, language: string, run: (c: ListingClient) => Promise<T>): Promise<T> {
  return withConnection(accountId, NETWORK, (con) => run(client(con, language, location)), droppedOnGoogle);
}

export async function listingConnection(accountId: string): Promise<ListingConnection> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { displayName: true, validatedAt: true } });
  if (!l) return { type: "desconectado", oauth, local: null };
  return { type: l.validatedAt ? "conectado" : "caiu", oauth, local: l.displayName };
}

function errorCode(e: unknown): ListingErrorCode | "caiu" {
  if (droppedOnGoogle(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return "caiu";
  return e instanceof GoogleListingError ? e.code : "indisponivel";
}

export async function listingState(accountId: string, business: ListingBusiness, language: string): Promise<ListingState> {
  const c = await listingConnection(accountId);
  if (c.type === "desconectado") return { tipo: "desconectado", oauth: c.oauth };
  const local = business.name;
  const location = business.googleLocation;
  if (!location) return { tipo: "sem_vinculo", oauth: c.oauth, local };
  if (c.type === "caiu") return { tipo: "caiu", oauth: c.oauth, local };
  try {
    const listing = await readOn(accountId, location, language, (l) => l.read());
    return { tipo: "conectado", local, listing };
  } catch (e) {
    const code = errorCode(e);
    if (code === "caiu") return { tipo: "caiu", oauth: c.oauth, local };
    return { tipo: "erro", oauth: c.oauth, local, codigo: code };
  }
}

export function prepareListing(accountId: string, business: ListingBusiness, input: unknown): ListingPreview | { ok: false; error: "sem_vinculo" } {
  const target = targetOf(business);
  if (!target) return { ok: false, error: "sem_vinculo" };
  return prepareEdit(systemSecret(), accountId, target, input);
}

async function syncBadges(accountId: string, profileId: string, listed: readonly GoogleService[]): Promise<void> {
  const reading = await readOffers(accountId, profileId);
  if (!reading.ok || !reading.exists) return;
  const current = reading.offers.services;
  const updated = current.map((i) => ({ ...i, onGoogle: isOnGoogle(i.name, listed) }));
  if (updated.some((i, n) => i.onGoogle !== current[n].onGoogle)) await storeList(accountId, profileId, "services", updated);
}

export type ListingSave = { input: unknown; signature: unknown; confirmed: unknown; local: unknown };

export async function saveListing(accountId: string, business: ListingBusiness, language: string, p: ListingSave): Promise<ListingResult> {
  const target = targetOf(business);
  if (!target) return { ok: false, error: "sem_vinculo" };
  if (p.local !== target.location) return { ok: false, error: "outro_vinculo" };
  const approval = listingApproval(accountId, business.id, new Date());
  const undo = () => approval.undo().catch((e) => console.error("[google-listing] approval", e));
  let r: Awaited<ReturnType<typeof saveConfirmed>>;
  try {
    r = await saveConfirmed({
      input: p.input,
      signature: p.signature,
      confirmed: p.confirmed,
      target,
      secret: systemSecret(),
      accountId,
      use: (fn) => readOn(accountId, target.location, language, fn),
      beforeWrite: approval.approve,
    });
  } catch (e) {
    await undo();
    const code = errorCode(e);
    return { ok: false, error: code === "caiu" ? "token" : code };
  }
  if (!r.ok) {
    await undo();
    return r;
  }
  await approval.saved(r.saved).catch((e) => console.error("[google-listing] app edit", e));
  await syncBadges(accountId, business.id, r.saved.listing.services).catch((e) => console.error("[google-listing] badges", e));
  return { ok: true, listing: r.saved.listing };
}

export type ServicesSubmitPreview =
  | { ok: true; newServices: GoogleService[]; onGoogle: number; structuredCount: number; services: GoogleService[]; signature: string; local: string }
  | { ok: false; error: ListingErrorCode | "nada" | "ilegivel" | "servicos_demais" | "sem_vinculo" };

export async function prepareServicesSubmit(accountId: string, business: ListingBusiness, language: string): Promise<ServicesSubmitPreview> {
  const target = targetOf(business);
  if (!target) return { ok: false, error: "sem_vinculo" };
  const reading = await readOffers(accountId, business.id);
  if (!reading.ok) return { ok: false, error: "ilegivel" };
  let listing: GoogleListing;
  try {
    listing = await readOn(accountId, target.location, language, (l) => l.read());
  } catch (e) {
    const code = errorCode(e);
    return { ok: false, error: code === "caiu" ? "token" : code };
  }
  if (!listing.canServices) return { ok: false, error: "servicos_bloqueados" };
  if (!listing.category) return { ok: false, error: "sem_categoria" };
  const { services, newServices } = mergeServices(listing.services, reading.offers.services);
  if (!newServices.length) {
    await syncBadges(accountId, business.id, listing.services).catch(() => {});
    return { ok: false, error: "nada" };
  }
  const preview = prepareEdit(systemSecret(), accountId, target, { servicos: services });
  if (!preview.ok) return { ok: false, error: preview.error === "servicos_demais" ? "servicos_demais" : "recusado" };
  return { ok: true, newServices, onGoogle: listing.services.length, structuredCount: listing.structuredCount, services: preview.edit.servicos ?? [], signature: preview.signature, local: target.location };
}

export type ReadServicesResult = { ok: true; added: number; onGoogle: number } | { ok: false; error: ListingErrorCode | "ilegivel" | "cheio" | "sem_vinculo" };

export async function readServicesFromGoogle(accountId: string, business: ListingBusiness, language: string, newId: () => string): Promise<ReadServicesResult> {
  const target = targetOf(business);
  if (!target) return { ok: false, error: "sem_vinculo" };
  const reading = await readOffers(accountId, business.id);
  if (!reading.ok) return { ok: false, error: "ilegivel" };
  let listing: GoogleListing;
  try {
    listing = await readOn(accountId, target.location, language, (l) => l.read());
  } catch (e) {
    const code = errorCode(e);
    return { ok: false, error: code === "caiu" ? "token" : code };
  }
  const current = reading.offers.services.map((i) => ({ ...i, onGoogle: isOnGoogle(i.name, listing.services) }));
  const missingItems = listing.services.filter((s) => !current.some((i) => isOnGoogle(i.name, [s])));
  if (current.length + missingItems.length > ITEMS_MAX) return { ok: false, error: "cheio" };
  const updated = [...current, ...missingItems.map((s) => ({ id: newId(), name: s.name, description: s.description, price: "", photos: 0, onGoogle: true }))];
  await storeList(accountId, business.id, "services", updated);
  return { ok: true, added: missingItems.length, onGoogle: listing.services.length };
}
