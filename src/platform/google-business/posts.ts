import "server-only";

import { prisma } from "@/platform/db/prisma";
import { withConnection } from "@/platform/google-connection/connection";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { ConnectionError, isTokenFailure, type Connection } from "@/platform/google-connection/types";
import { systemSecret } from "@/platform/crypto/secret";
import { oneAtATime } from "@/platform/one-at-a-time";

import type { GooglePost } from "./local-posts";
import { listProfilePhotos, type ProfilePhoto } from "./media";
import { localPostsClient, LocalPostsError, preparePreview, publishConfirmed, type LocalPostsClient, type GoogleErrorCode, type Preview, type PublishResult } from "./local-posts-api";

const NETWORK = "GOOGLE_BUSINESS" as const;

export type EditState =
  | { type: "desconectado"; oauth: boolean }
  | { type: "caiu"; oauth: boolean; local: string }
  | { type: "conectado"; local: string; posts: GooglePost[] }
  | { type: "erro"; oauth: boolean; local: string; code: GoogleErrorCode };

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof LocalPostsError && e.code === "token");

function client(con: Connection, language: string, location?: string | null): LocalPostsClient {
  return localPostsClient({ token: con.token, local: location ?? con.externalAccountId, language });
}

export async function editState(accountId: string, language: string, location?: string | null, howMany?: number): Promise<EditState> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { displayName: true, validatedAt: true } });
  if (!l) return { type: "desconectado", oauth };
  if (!l.validatedAt) return { type: "caiu", oauth, local: l.displayName };
  try {
    const posts = await withConnection(accountId, NETWORK, (con) => client(con, language, location).list(howMany), droppedOnGoogle);
    return { type: "conectado", local: l.displayName, posts };
  } catch (e) {
    if (droppedOnGoogle(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return { type: "caiu", oauth, local: l.displayName };
    return { type: "erro", oauth, local: l.displayName, code: e instanceof LocalPostsError ? e.code : "indisponivel" };
  }
}

export function preparePost(accountId: string, target: unknown, input: unknown, location: string | null = null): Preview {
  return preparePreview(systemSecret(), accountId, target, input, location);
}

type PublishRequest = { target: unknown; input: unknown; signature: unknown; confirmed: unknown; othersPosts?: ReadonlySet<string> };

const inAccount = oneAtATime();

export async function publishPost(accountId: string, language: string, p: PublishRequest, location?: string | null): Promise<PublishResult> {
  return inAccount(accountId, () => publishNow(accountId, language, p, location));
}

async function publishNow(accountId: string, language: string, p: PublishRequest, location?: string | null): Promise<PublishResult> {
  try {
    return await publishConfirmed({
      ...p,
      secret: systemSecret(),
      accountId,
      location: location ?? null,
      use: (fn) => withConnection(accountId, NETWORK, (con) => fn(client(con, language, location)), droppedOnGoogle),
    });
  } catch (e) {
    if (droppedOnGoogle(e) || e instanceof ConnectionError) return { ok: false, error: "token" };
    return { ok: false, error: "indisponivel" };
  }
}

export async function profileLocation(accountId: string, profileId: string): Promise<string | null> {
  const profile = await prisma.googleProfile.findFirst({ where: { id: profileId, accountId, active: true }, select: { googleLocation: true } });
  return profile?.googleLocation ?? null;
}

export type PhotosResult = { ok: true; photos: ProfilePhoto[] } | { ok: false; error: "desconectado" | "caiu" | GoogleErrorCode };

export async function profilePhotos(accountId: string, location?: string | null): Promise<PhotosResult> {
  const row = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { validatedAt: true } });
  if (!row) return { ok: false, error: "desconectado" };
  if (!row.validatedAt) return { ok: false, error: "caiu" };
  try {
    const photos = await withConnection(accountId, NETWORK, (con) => listProfilePhotos({ token: con.token, location: location ?? con.externalAccountId }), droppedOnGoogle);
    return { ok: true, photos };
  } catch (e) {
    if (droppedOnGoogle(e) || (e instanceof ConnectionError && e.failure === "expiredToken")) return { ok: false, error: "caiu" };
    return { ok: false, error: e instanceof LocalPostsError ? e.code : "indisponivel" };
  }
}
