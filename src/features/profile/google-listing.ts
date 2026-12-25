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
  | { tipo: "conectado"; local: string; ficha: GoogleListing }
  | { tipo: "erro"; oauth: boolean; local: string; codigo: ListingErrorCode };

export type ListingConnection = { tipo: "desconectado" | "caiu" | "conectado"; oauth: boolean; local: string | null };

export type BusinessRefusal = "sem_vinculo" | "outro_vinculo";

export type ListingResult = { ok: true; ficha: GoogleListing } | { ok: false; erro: EditError | ListingErrorCode | "confirmar" | BusinessRefusal; detalhe?: string | null };

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof GoogleListingError && e.codigo === "token");

function client(con: Connection, language: string, location: string): ListingClient {
  return listingClient({ token: con.token, local: location, idioma: language });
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
  if (!l) return { tipo: "desconectado", oauth, local: null };
  return { tipo: l.validatedAt ? "conectado" : "caiu", oauth, local: l.displayName };
}

function errorCode(e: unknown): ListingErrorCode | "caiu" {
  if (droppedOnGoogle(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return "caiu";
  return e instanceof GoogleListingError ? e.codigo : "indisponivel";
}

export async function listingState(accountId: string, business: ListingBusiness, language: string): Promise<ListingState> {
  const c = await listingConnection(accountId);
  if (c.tipo === "desconectado") return { tipo: "desconectado", oauth: c.oauth };
  const local = business.name;
  const location = business.googleLocation;
  if (!location) return { tipo: "sem_vinculo", oauth: c.oauth, local };
  if (c.tipo === "caiu") return { tipo: "caiu", oauth: c.oauth, local };
  try {
    const listing = await readOn(accountId, location, language, (l) => l.ler());
    return { tipo: "conectado", local, ficha: listing };
  } catch (e) {
    const code = errorCode(e);
    if (code === "caiu") return { tipo: "caiu", oauth: c.oauth, local };
    return { tipo: "erro", oauth: c.oauth, local, codigo: code };
  }
}

export function prepareListing(accountId: string, business: ListingBusiness, input: unknown): ListingPreview | { ok: false; erro: "sem_vinculo" } {
  const target = targetOf(business);
  if (!target) return { ok: false, erro: "sem_vinculo" };
  return prepareEdit(systemSecret(), accountId, target, input);
}

async function syncBadges(accountId: string, profileId: string, noGoogle: readonly GoogleService[]): Promise<void> {
  const reading = await readOffers(accountId, profileId);
  if (!reading.ok || !reading.existe) return;
  const current = reading.offers.services;
  const nova = current.map((i) => ({ ...i, onGoogle: isOnGoogle(i.name, noGoogle) }));
  if (nova.some((i, n) => i.onGoogle !== current[n].onGoogle)) await storeList(accountId, profileId, "services", nova);
}

export type ListingSave = { input: unknown; assinatura: unknown; confirmed: unknown; local: unknown };

export async function saveListing(accountId: string, business: ListingBusiness, language: string, p: ListingSave): Promise<ListingResult> {
  const target = targetOf(business);
  if (!target) return { ok: false, erro: "sem_vinculo" };
  if (p.local !== target.location) return { ok: false, erro: "outro_vinculo" };
  const approval = listingApproval(accountId, business.id, new Date());
  const undo = () => approval.undo().catch((e) => console.error("[google-listing] approval", e));
  let r: Awaited<ReturnType<typeof saveConfirmed>>;
  try {
    r = await saveConfirmed({
      input: p.input,
      assinatura: p.assinatura,
      confirmed: p.confirmed,
      target,
      segredo: systemSecret(),
      accountId,
      use: (fn) => readOn(accountId, target.location, language, fn),
      beforeWrite: approval.approve,
    });
  } catch (e) {
    await undo();
    const code = errorCode(e);
    return { ok: false, erro: code === "caiu" ? "token" : code };
  }
  if (!r.ok) {
    await undo();
    return r;
  }
  await approval.saved(r.saved).catch((e) => console.error("[google-listing] app edit", e));
  await syncBadges(accountId, business.id, r.saved.ficha.servicos).catch((e) => console.error("[google-listing] badges", e));
  return { ok: true, ficha: r.saved.ficha };
}

export type ServicesSubmitPreview =
  | { ok: true; novos: GoogleService[]; onGoogle: number; estruturados: number; servicos: GoogleService[]; assinatura: string; local: string }
  | { ok: false; erro: ListingErrorCode | "nada" | "ilegivel" | "servicos_demais" | "sem_vinculo" };

export async function prepareServicesSubmit(accountId: string, business: ListingBusiness, language: string): Promise<ServicesSubmitPreview> {
  const target = targetOf(business);
  if (!target) return { ok: false, erro: "sem_vinculo" };
  const reading = await readOffers(accountId, business.id);
  if (!reading.ok) return { ok: false, erro: "ilegivel" };
  let listing: GoogleListing;
  try {
    listing = await readOn(accountId, target.location, language, (l) => l.ler());
  } catch (e) {
    const code = errorCode(e);
    return { ok: false, erro: code === "caiu" ? "token" : code };
  }
  if (!listing.canServices) return { ok: false, erro: "servicos_bloqueados" };
  if (!listing.categoria) return { ok: false, erro: "sem_categoria" };
  const { servicos, novos } = mergeServices(listing.servicos, reading.offers.services);
  if (!novos.length) {
    await syncBadges(accountId, business.id, listing.servicos).catch(() => {});
    return { ok: false, erro: "nada" };
  }
  const preview = prepareEdit(systemSecret(), accountId, target, { servicos });
  if (!preview.ok) return { ok: false, erro: preview.erro === "servicos_demais" ? "servicos_demais" : "recusado" };
  return { ok: true, novos, onGoogle: listing.servicos.length, estruturados: listing.estruturados, servicos: preview.edit.servicos ?? [], assinatura: preview.assinatura, local: target.location };
}

export type ReadServicesResult = { ok: true; added: number; onGoogle: number } | { ok: false; erro: ListingErrorCode | "ilegivel" | "cheio" | "sem_vinculo" };

export async function readServicesFromGoogle(accountId: string, business: ListingBusiness, language: string, newId: () => string): Promise<ReadServicesResult> {
  const target = targetOf(business);
  if (!target) return { ok: false, erro: "sem_vinculo" };
  const reading = await readOffers(accountId, business.id);
  if (!reading.ok) return { ok: false, erro: "ilegivel" };
  let listing: GoogleListing;
  try {
    listing = await readOn(accountId, target.location, language, (l) => l.ler());
  } catch (e) {
    const code = errorCode(e);
    return { ok: false, erro: code === "caiu" ? "token" : code };
  }
  const current = reading.offers.services.map((i) => ({ ...i, onGoogle: isOnGoogle(i.name, listing.servicos) }));
  const missingItems = listing.servicos.filter((s) => !current.some((i) => isOnGoogle(i.name, [s])));
  if (current.length + missingItems.length > ITEMS_MAX) return { ok: false, erro: "cheio" };
  const nova = [...current, ...missingItems.map((s) => ({ id: newId(), name: s.nome, description: s.descricao, price: "", photos: 0, onGoogle: true }))];
  await storeList(accountId, business.id, "services", nova);
  return { ok: true, added: missingItems.length, onGoogle: listing.servicos.length };
}
