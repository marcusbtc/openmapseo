import "server-only";

import type { ReviewInput } from "@/features/reviews/machine";
import { prisma } from "@/platform/db/prisma";
import { withConnection } from "@/features/connections/accounts";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { ConnectionError, isTokenFailure, type Connection } from "@/platform/google-connection/types";

import { LocalPostsError, type GoogleErrorCode } from "./local-posts-api";
import { reviewsClient, type ReviewsClient } from "./replies-api";

const NETWORK = "GOOGLE_BUSINESS" as const;

export type GoogleLink = { tipo: "desconectado"; oauth: boolean } | { tipo: "caiu"; oauth: boolean; local: string } | { tipo: "conectado"; local: string };

export type GoogleResult<T> = { ok: true; valor: T } | { ok: false; erro: GoogleErrorCode; detalhe?: string | null };

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof LocalPostsError && e.codigo === "token");

function client(con: Connection, location: string | null): ReviewsClient {
  return reviewsClient({ token: con.token, local: location ?? con.externalAccountId });
}

export async function googleLink(accountId: string): Promise<GoogleLink> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { displayName: true, validatedAt: true } });
  if (!l) return { tipo: "desconectado", oauth };
  if (!l.validatedAt) return { tipo: "caiu", oauth, local: l.displayName };
  return { tipo: "conectado", local: l.displayName };
}

async function comGoogle<T>(accountId: string, location: string | null, fn: (c: ReviewsClient) => Promise<T>): Promise<GoogleResult<T>> {
  try {
    return { ok: true, valor: await withConnection(accountId, NETWORK, (con) => fn(client(con, location)), droppedOnGoogle) };
  } catch (e) {
    if (e instanceof LocalPostsError) return { ok: false, erro: e.codigo, detalhe: e.detalhe };
    if (droppedOnGoogle(e) || e instanceof ConnectionError) return { ok: false, erro: "token" };
    return { ok: false, erro: "indisponivel" };
  }
}

export function fetchGoogleReviews(accountId: string, location: string | null): Promise<GoogleResult<ReviewInput[]>> {
  return comGoogle(accountId, location, (c) => c.list());
}

export function replyOnGoogle(accountId: string, location: string | null, name: string, text: string): Promise<GoogleResult<string>> {
  return comGoogle(accountId, location, (c) => c.reply(name, text));
}

export type LocationsGoogle = {
  list: (location: string) => Promise<ReviewInput[]>;
  read: (location: string, name: string) => Promise<ReviewInput>;
  reply: (location: string, name: string, text: string) => Promise<string>;
};

export function withLocationsGoogle<T>(accountId: string, run: (google: LocationsGoogle) => Promise<T>): Promise<T> {
  return withConnection(
    accountId,
    NETWORK,
    (con) =>
      run({
        list: (location) => reviewsClient({ token: con.token, local: location }).list(),
        read: (location, name) => reviewsClient({ token: con.token, local: location }).read(name),
        reply: (location, name, text) => reviewsClient({ token: con.token, local: location }).reply(name, text),
      }),
    droppedOnGoogle,
  );
}
