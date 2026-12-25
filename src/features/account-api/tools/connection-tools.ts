import "server-only";

import { z } from "zod";

import { disconnectNetwork, testConnection } from "@/features/connections/accounts";
import { refreshList } from "@/platform/google-business/locations-refresh";
import { readList, saveSelection } from "@/platform/google-business/locations-store";
import { prisma } from "@/platform/db/prisma";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { listActiveKeys, revokeAccountKey } from "@/features/account-api/keys";
import { requireKeyOwner } from "@/features/account-api/owner";
import { GRANT_SCOPES, grantScopesOf } from "@/features/account-api/scopes";
import { fail, isoDate } from "@/features/account-api/shared";

const NETWORK = "GOOGLE_BUSINESS";

const testConnectionAction = defineAction({
  name: "test_connection",
  description: "Check a Google Business access or refresh token before connecting it, and say which Google account it belongs to. Nothing is stored. Owner or manager key only.",
  scope: "write",
  method: "POST",
  path: "/connections/test",
  input: z.object({
    token: z.string().min(1).max(4000).describe("Access or refresh token."),
    client_id: z.string().max(300).optional().describe("OAuth client id, needed with a refresh token of your own app."),
    client_secret: z.string().max(300).optional(),
  }),
  output: z.object({ ok: z.boolean(), message: z.string(), account: z.string().nullable(), expiresAt: isoDate.nullable() }),
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    const r = await testConnection(NETWORK, { token: args.token, clientId: args.client_id, clientSecret: args.client_secret });
    return { ok: r.ok, message: r.message, account: r.account ?? null, expiresAt: r.expiresAt ?? null };
  },
});

const disconnectGoogle = defineAction({
  name: "disconnect_google",
  description: "Remove the Google Business connection of the account and the list of its businesses. Profiles linked to Google stop being active. Owner or manager key only. Connecting again needs a person in the app, so confirm must be true.",
  scope: "write",
  method: "POST",
  path: "/connections/google/disconnect",
  destructive: true,
  input: z.object({ confirm: z.literal(true).describe("Must be true.") }),
  output: z.object({ disconnected: z.boolean() }),
  async run(context) {
    await requireKeyOwner(context, "gerirConta");
    const existed = await prisma.connectedAccount.count({ where: { accountId: context.accountId, network: NETWORK } });
    if (!existed) return fail("sem_conexao");
    const r = await disconnectNetwork(context.accountId, NETWORK);
    return { disconnected: r.ok };
  },
});

const listApiKeys = defineAction({
  name: "list_api_keys",
  description: "The active API keys of the account: id, name, visible prefix, scopes, when each was created and last used. Never returns a key. Owner or manager key only.",
  scope: "read",
  method: "GET",
  path: "/keys",
  input: z.object({}),
  output: z.object({
    keys: z.array(z.object({ id: z.string(), name: z.string(), prefix: z.string().describe("First characters of the key."), scopes: z.array(z.enum(GRANT_SCOPES)), createdAt: isoDate, lastUsedAt: isoDate.nullable(), current: z.boolean().describe("true for the key making this call.") })),
  }),
  async run(context) {
    await requireKeyOwner(context, "gerirConta");
    const keys = await listActiveKeys(context.accountId);
    return { keys: keys.map((k) => ({ id: k.id, name: k.name, prefix: k.prefix, scopes: grantScopesOf(k.scopes), createdAt: k.createdAt.toISOString(), lastUsedAt: k.lastUsedAt?.toISOString() ?? null, current: k.id === context.key.id })) };
  },
});

const revokeApiKey = defineAction({
  name: "revoke_api_key",
  description: "Revoke an API key by id. A key may always revoke itself; revoking another key needs an owner or manager key. The revoked key stops working at once.",
  scope: "write",
  method: "POST",
  path: "/keys/{id}/revoke",
  destructive: true,
  input: z.object({ id: z.string().min(1).max(64).describe("Key id from list_api_keys.") }),
  output: z.object({ id: z.string(), revoked: z.literal(true) }),
  async run(context, args) {
    const id = String(args.id);
    if (id !== context.key.id) await requireKeyOwner(context, "gerirConta");
    if (!(await revokeAccountKey(context.accountId, id))) return fail("nao_achou");
    return { id, revoked: true as const };
  },
});

const business = z.object({
  id: z.string().describe("Pass it to save_google_businesses."),
  title: z.string(),
  address: z.string().nullable(),
  city: z.string().nullable(),
  category: z.string().nullable(),
  googleAccount: z.string().describe("Name of the Google account or location group."),
  verified: z.boolean().nullable(),
  closed: z.boolean(),
  inUse: z.boolean().describe("true when the business is a profile of this account."),
});

async function businessesView(accountId: string) {
  const list = await readList(accountId);
  return {
    listedAt: list.listedAt?.toISOString() ?? null,
    inUse: list.usedItems,
    businesses: list.locais.map((l) => ({ id: l.id, title: l.title, address: l.endereco, city: l.city, category: l.category, googleAccount: l.contaNome, verified: l.verificada, closed: l.fechada, inUse: l.selecionada })),
  };
}

const businessesOutput = z.object({ listedAt: isoDate.nullable().describe("When the list was last read from Google."), inUse: z.number(), businesses: z.array(business) });

const listGoogleBusinesses = defineAction({
  name: "list_google_businesses",
  description: "The businesses of the connected Google account, and which of them are in use as profiles of this account. Owner or manager key only.",
  scope: "read",
  method: "GET",
  path: "/connections/google/businesses",
  input: z.object({}),
  output: businessesOutput,
  async run(context) {
    await requireKeyOwner(context, "gerirConta");
    return businessesView(context.accountId);
  },
});

const saveGoogleBusinesses = defineAction({
  name: "save_google_businesses",
  description: "Choose which Google businesses are in use. Send every id that should be in use; the others stop being active profiles. Free. Owner or manager key only.",
  scope: "write",
  method: "POST",
  path: "/connections/google/businesses",
  input: z.object({ ids: z.array(z.string().min(1).max(64)).max(5000).describe("Ids from list_google_businesses.") }),
  output: businessesOutput,
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    const saved = await saveSelection(context.accountId, args.ids as string[]);
    if (!saved.ok) return fail(saved.codigo);
    return businessesView(context.accountId);
  },
});

const refreshGoogleBusinesses = defineAction({
  name: "refresh_google_businesses",
  description: "Read the business list from the connected Google account again. Free. Owner or manager key only. Once every 90 seconds.",
  scope: "write",
  method: "POST",
  path: "/connections/google/businesses/refresh",
  input: z.object({}),
  output: businessesOutput.extend({ withError: z.number().describe("Google accounts whose businesses could not be read.") }),
  async run(context) {
    await requireKeyOwner(context, "gerirConta");
    const done = await refreshList(context.accountId);
    if (!done.ok) {
      if (done.mensagem === "wait") return fail("lista_espere");
      const connected = await prisma.connectedAccount.count({ where: { accountId: context.accountId, network: NETWORK } });
      return fail(connected ? "lista_falhou" : "sem_conexao");
    }
    return { ...(await businessesView(context.accountId)), withError: done.withError };
  },
});

export const CONNECTION_ACTIONS: AccountAction[] = [testConnectionAction, disconnectGoogle, listApiKeys, revokeApiKey, listGoogleBusinesses, saveGoogleBusinesses, refreshGoogleBusinesses];
