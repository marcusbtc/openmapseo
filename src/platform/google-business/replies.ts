import "server-only";

import { type ReviewInput, reviewsClient, type ReviewsClient } from "./replies-api";
import { prisma } from "@/platform/db/prisma";
import { withConnection } from "@/platform/google-connection/connection";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { ConnectionError, isTokenFailure, type Connection } from "@/platform/google-connection/types";

import { LocalPostsError, type GoogleErrorCode } from "./local-posts-api";

const NETWORK = "GOOGLE_BUSINESS" as const;

export type GoogleLink = { type: "desconectado"; oauth: boolean } | { type: "caiu"; oauth: boolean; local: string } | { type: "conectado"; local: string };

export type GoogleResult<T> = { ok: true; value: T } | { ok: false; error: GoogleErrorCode; detail?: string | null };

const droppedOnGoogle = (e: unknown) => isTokenFailure(e) || (e instanceof LocalPostsError && e.code === "token");

function client(con: Connection, location: string | null): ReviewsClient {
  return reviewsClient({ token: con.token, local: location ?? con.externalAccountId });
}

export async function googleLink(accountId: string): Promise<GoogleLink> {
  const oauth = isOAuthEnabled("google-empresa");
  const l = await prisma.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: NETWORK } }, select: { displayName: true, validatedAt: true } });
  if (!l) return { type: "desconectado", oauth };
  if (!l.validatedAt) return { type: "caiu", oauth, local: l.displayName };
  return { type: "conectado", local: l.displayName };
}

async function withGoogle<T>(accountId: string, location: string | null, fn: (c: ReviewsClient) => Promise<T>): Promise<GoogleResult<T>> {
  try {
    return { ok: true, value: await withConnection(accountId, NETWORK, (con) => fn(client(con, location)), droppedOnGoogle) };
  } catch (e) {
    if (e instanceof LocalPostsError) return { ok: false, error: e.code, detail: e.detail };
    if (droppedOnGoogle(e) || e instanceof ConnectionError) return { ok: false, error: "token" };
    return { ok: false, error: "indisponivel" };
  }
}

export function fetchGoogleReviews(accountId: string, location: string | null): Promise<GoogleResult<ReviewInput[]>> {
  return withGoogle(accountId, location, (c) => c.list());
}

export function replyOnGoogle(accountId: string, location: string | null, name: string, text: string): Promise<GoogleResult<string>> {
  return withGoogle(accountId, location, (c) => c.reply(name, text));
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
