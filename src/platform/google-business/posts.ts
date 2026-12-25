import "server-only";

import { prisma } from "@/platform/db/prisma";
import { withConnection } from "@/platform/google-connection/connection";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { ConnectionError, isTokenFailure, type Connection } from "@/platform/google-connection/types";
import { systemSecret } from "@/platform/crypto/secret";

import type { GooglePost } from "./local-posts";
import { listProfilePhotos, type ProfilePhoto } from "./media";
import { localPostsClient, LocalPostsError, preparePreview, publishConfirmed, type LocalPostsClient, type GoogleErrorCode, type Preview, type PublishResult } from "./local-posts-api";

const NETWORK = "GOOGLE_BUSINESS" as const;

export type EditState =
  | { tipo: "desconectado"; oauth: boolean }
  | { tipo: "caiu"; oauth: boolean; local: string }
  | { tipo: "conectado"; local: string; postagens: GooglePost[] }
  | { tipo: "erro"; oauth: boolean; local: string; codigo: GoogleErrorCode };

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof LocalPostsError && e.codigo === "token");

function client(con: Connection, language: string, location?: string | null): LocalPostsClient {
  return localPostsClient({ token: con.token, local: location ?? con.externalAccountId, language: language });
}

export async function editState(accountId: string, language: string, location?: string | null, howMany?: number): Promise<EditState> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { displayName: true, validatedAt: true } });
  if (!l) return { tipo: "desconectado", oauth };
  if (!l.validatedAt) return { tipo: "caiu", oauth, local: l.displayName };
  try {
    const posts = await withConnection(accountId, NETWORK, (con) => client(con, language, location).list(howMany), droppedOnGoogle);
    return { tipo: "conectado", local: l.displayName, postagens: posts };
  } catch (e) {
    if (droppedOnGoogle(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return { tipo: "caiu", oauth, local: l.displayName };
    return { tipo: "erro", oauth, local: l.displayName, codigo: e instanceof LocalPostsError ? e.codigo : "indisponivel" };
  }
}

export function preparePost(accountId: string, target: unknown, input: unknown, location: string | null = null): Preview {
  return preparePreview(systemSecret(), accountId, target, input, location);
}

export async function publishPost(accountId: string, language: string, p: { alvo: unknown; input: unknown; assinatura: unknown; confirmed: unknown }, location?: string | null): Promise<PublishResult> {
  try {
    return await publishConfirmed({
      ...p,
      secret: systemSecret(),
      accountId,
      location: location ?? null,
      use: (fn) => withConnection(accountId, NETWORK, (con) => fn(client(con, language, location)), droppedOnGoogle),
    });
  } catch (e) {
    if (droppedOnGoogle(e) || e instanceof ConnectionError) return { ok: false, erro: "token" };
    return { ok: false, erro: "indisponivel" };
  }
}

export async function profileLocation(accountId: string, profileId: string): Promise<string | null> {
  const profile = await prisma.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { googleLocation: true } });
  return profile?.googleLocation ?? null;
}

export type PhotosResult = { ok: true; photos: ProfilePhoto[] } | { ok: false; erro: "desconectado" | "caiu" | GoogleErrorCode };

export async function profilePhotos(accountId: string, location?: string | null): Promise<PhotosResult> {
  const row = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  if (!row) return { ok: false, erro: "desconectado" };
  if (!row.validatedAt) return { ok: false, erro: "caiu" };
  try {
    const photos = await withConnection(accountId, NETWORK, (con) => listProfilePhotos({ token: con.token, location: location ?? con.externalAccountId }), droppedOnGoogle);
    return { ok: true, photos };
  } catch (e) {
    if (droppedOnGoogle(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return { ok: false, erro: "caiu" };
    return { ok: false, erro: e instanceof LocalPostsError ? e.codigo : "indisponivel" };
  }
}
