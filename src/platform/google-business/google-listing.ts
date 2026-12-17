import "server-only";

import { storeList, readOffers } from "@/features/offers/store";
import { ITEMS_MAX } from "@/features/offers/model";
import { prisma } from "@/platform/db/prisma";
import { withConnection } from "@/features/connections/accounts";
import { isOAuthEnabled } from "@/features/connections/oauth";
import { ConnectionError, isTokenFailure, type Connection } from "@/features/connections/types";
import { systemSecret } from "@/platform/crypto/secret";

import { isOnGoogle, mergeServices, type GoogleListing, type GoogleService } from "./listing";
import { listingClient, GoogleListingError, prepareEdit, saveConfirmed, type ListingClient, type ListingErrorCode, type ListingPreview, type ListingResult } from "./listing-api";

const NETWORK = "GOOGLE_BUSINESS" as const;

export type ListingState =
  | { tipo: "desconectado"; oauth: boolean }
  | { tipo: "caiu"; oauth: boolean; local: string }
  | { tipo: "conectado"; local: string; ficha: GoogleListing }
  | { tipo: "erro"; oauth: boolean; local: string; codigo: ListingErrorCode };

export type ListingConnection = { tipo: "desconectado" | "caiu" | "conectado"; oauth: boolean; local: string | null };

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof GoogleListingError && e.codigo === "token");

function client(con: Connection, language: string): ListingClient {
  return listingClient({ token: con.token, local: con.externalAccountId, idioma: language });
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

export async function listingState(accountId: string, language: string): Promise<ListingState> {
  const c = await listingConnection(accountId);
  if (c.tipo === "desconectado") return { tipo: "desconectado", oauth: c.oauth };
  const local = c.local ?? "";
  if (c.tipo === "caiu") return { tipo: "caiu", oauth: c.oauth, local };
  try {
    const listing = await withConnection(accountId, NETWORK, (con) => client(con, language).ler(), droppedOnGoogle);
    return { tipo: "conectado", local, ficha: listing };
  } catch (e) {
    const code = errorCode(e);
    if (code === "caiu") return { tipo: "caiu", oauth: c.oauth, local };
    return { tipo: "erro", oauth: c.oauth, local, codigo: code };
  }
}

export function prepareListing(accountId: string, input: unknown): ListingPreview {
  return prepareEdit(systemSecret(), accountId, input);
}

async function syncBadges(accountId: string, noGoogle: readonly GoogleService[]): Promise<void> {
  const reading = await readOffers(accountId);
  if (!reading.ok || !reading.existe) return;
  const current = reading.offers.services;
  const nova = current.map((i) => ({ ...i, onGoogle: isOnGoogle(i.name, noGoogle) }));
  if (nova.some((i, n) => i.onGoogle !== current[n].onGoogle)) await storeList(accountId, "services", nova);
}

export async function saveListing(accountId: string, language: string, p: { input: unknown; assinatura: unknown; confirmed: unknown }): Promise<ListingResult> {
  let r: ListingResult;
  try {
    r = await saveConfirmed({
      ...p,
      segredo: systemSecret(),
      accountId,
      use: (fn) => withConnection(accountId, NETWORK, (con) => fn(client(con, language)), droppedOnGoogle),
    });
  } catch (e) {
    const code = errorCode(e);
    return { ok: false, erro: code === "caiu" ? "token" : code };
  }
  if (r.ok) await syncBadges(accountId, r.ficha.servicos).catch((e) => console.error("[google-listing] badges", e));
  return r;
}

export type ServicesSubmitPreview =
  | { ok: true; novos: GoogleService[]; onGoogle: number; estruturados: number; servicos: GoogleService[]; assinatura: string }
  | { ok: false; erro: ListingErrorCode | "nada" | "ilegivel" | "servicos_demais" };

export async function prepareServicesSubmit(accountId: string, language: string): Promise<ServicesSubmitPreview> {
  const reading = await readOffers(accountId);
  if (!reading.ok) return { ok: false, erro: "ilegivel" };
  let listing: GoogleListing;
  try {
    listing = await withConnection(accountId, NETWORK, (con) => client(con, language).ler(), droppedOnGoogle);
  } catch (e) {
    const code = errorCode(e);
    return { ok: false, erro: code === "caiu" ? "token" : code };
  }
  if (!listing.canServices) return { ok: false, erro: "servicos_bloqueados" };
  if (!listing.categoria) return { ok: false, erro: "sem_categoria" };
  const { servicos, novos } = mergeServices(listing.servicos, reading.offers.services);
  if (!novos.length) {
    await syncBadges(accountId, listing.servicos).catch(() => {});
    return { ok: false, erro: "nada" };
  }
  const preview = prepareEdit(systemSecret(), accountId, { servicos });
  if (!preview.ok) return { ok: false, erro: preview.erro === "servicos_demais" ? "servicos_demais" : "recusado" };
  return { ok: true, novos, onGoogle: listing.servicos.length, estruturados: listing.estruturados, servicos: preview.edit.servicos ?? [], assinatura: preview.assinatura };
}

export type ReadServicesResult = { ok: true; added: number; onGoogle: number } | { ok: false; erro: ListingErrorCode | "ilegivel" | "cheio" };

export async function readServicesFromGoogle(accountId: string, language: string, newId: () => string): Promise<ReadServicesResult> {
  const reading = await readOffers(accountId);
  if (!reading.ok) return { ok: false, erro: "ilegivel" };
  let listing: GoogleListing;
  try {
    listing = await withConnection(accountId, NETWORK, (con) => client(con, language).ler(), droppedOnGoogle);
  } catch (e) {
    const code = errorCode(e);
    return { ok: false, erro: code === "caiu" ? "token" : code };
  }
  const current = reading.offers.services.map((i) => ({ ...i, onGoogle: isOnGoogle(i.name, listing.servicos) }));
  const missingItems = listing.servicos.filter((s) => !current.some((i) => isOnGoogle(i.name, [s])));
  if (current.length + missingItems.length > ITEMS_MAX) return { ok: false, erro: "cheio" };
  const nova = [...current, ...missingItems.map((s) => ({ id: newId(), name: s.nome, description: s.descricao, price: "", photos: 0, onGoogle: true }))];
  await storeList(accountId, "services", nova);
  return { ok: true, added: missingItems.length, onGoogle: listing.servicos.length };
}
