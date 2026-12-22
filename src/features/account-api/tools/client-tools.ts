import "server-only";

import { z } from "zod";

import { CLIENT_LOCATIONS_MAX, CLIENT_NAME_MAX, CLIENT_NAME_MIN } from "@/features/clients/model";
import { panelLink } from "@/features/clients/links";
import { createClient, deleteClient, listClients, readClient, revokeClient, shareClient, updateClient, type ClientSaveResult, type ClientView } from "@/features/clients/store";
import { publicUrl } from "@/platform/config";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { requireKeyOwner } from "@/features/account-api/owner";
import { fail, idempotencyKey, isoDate } from "@/features/account-api/shared";

const MANAGER = "Owner or manager key only.";

const client = z.object({
  id: z.string(),
  name: z.string(),
  locations: z.array(z.object({ id: z.string().describe("Profile id."), name: z.string(), city: z.string().nullable() })),
  panelUrl: z.string().nullable().describe("Read-only page with every location of the client. null when no link is active."),
  sharedAt: isoDate.nullable().describe("When the active link was created."),
  createdAt: isoDate,
});

const clientId = z.string().min(1).max(64).describe("Client id from list_clients.");
const name = z.string().min(CLIENT_NAME_MIN).max(CLIENT_NAME_MAX).describe(`Client name, ${CLIENT_NAME_MIN} to ${CLIENT_NAME_MAX} characters.`);
const profileIds = z.array(z.string().min(1).max(64)).min(1).max(CLIENT_LOCATIONS_MAX).describe("Profile ids from list_profiles. Ids that are not in the account are left out.");

async function view(c: ClientView) {
  return {
    id: c.id,
    name: c.name,
    locations: c.locations,
    panelUrl: c.token ? panelLink(await publicUrl(), c.token) : null,
    sharedAt: c.sharedAt?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
  };
}

function saved(result: ClientSaveResult): ClientView {
  if (result.ok) return result.client;
  if (result.code === "name") throw new AccountApiError(400, "invalid_params", `name must have ${CLIENT_NAME_MIN} to ${CLIENT_NAME_MAX} characters.`);
  if (result.code === "locations") throw new AccountApiError(400, "invalid_params", "profile_ids: none of these profiles is in the account.");
  return fail("nao_achou");
}

const listClientsAction = defineAction({
  name: "list_clients",
  description: `Clients of the agency: each groups locations (profiles) and may have a read-only panel link that shows every location with its latest rank grid metrics, health score, rating and last report. ${MANAGER}`,
  scope: "read",
  method: "GET",
  path: "/clients",
  input: z.object({}),
  output: z.object({ clients: z.array(client) }),
  async run(context) {
    await requireKeyOwner(context, "gerirConta");
    return { clients: await Promise.all((await listClients(context.accountId)).map(view)) };
  },
});

const createClientAction = defineAction({
  name: "create_client",
  description: `Group locations under a client name. Free. share true also creates the panel link: a long random address anyone can open, with no prices and no edit buttons, that never shows another account's data. ${MANAGER}`,
  scope: "write",
  method: "POST",
  path: "/clients",
  idempotency: "replay",
  input: z.object({
    name,
    profile_ids: profileIds,
    share: z.boolean().default(false).describe("true to create the panel link now."),
    idempotency_key: idempotencyKey,
  }),
  output: client,
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    const created = saved(await createClient(context.accountId, { name: args.name, profileIds: args.profile_ids }));
    if (args.share === true) await shareClient(context.accountId, created.id);
    return view((await readClient(context.accountId, created.id)) ?? created);
  },
});

const updateClientAction = defineAction({
  name: "update_client",
  description: `Rename a client or replace its locations. Fields left out keep their value. The panel link stays the same. ${MANAGER}`,
  scope: "write",
  method: "POST",
  path: "/clients/{id}",
  input: z.object({ id: clientId, name: name.optional(), profile_ids: profileIds.optional() }),
  output: client,
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    return view(saved(await updateClient(context.accountId, String(args.id), { name: args.name, profileIds: args.profile_ids })));
  },
});

const shareClientAction = defineAction({
  name: "create_client_link",
  description: `Create the read-only panel link of a client, or return the active one. Free. After revoke_client_link this makes a new address; the old one stays dead. ${MANAGER}`,
  scope: "write",
  method: "POST",
  path: "/clients/{id}/link",
  input: z.object({ id: clientId }),
  output: client,
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    if (!(await shareClient(context.accountId, String(args.id)))) return fail("nao_achou");
    const found = await readClient(context.accountId, String(args.id));
    return found ? view(found) : fail("nao_achou");
  },
});

const revokeClientAction = defineAction({
  name: "revoke_client_link",
  description: `Turn off the panel link of a client. The address answers 404 from then on. The client and its locations stay. ${MANAGER}`,
  scope: "write",
  method: "POST",
  path: "/clients/{id}/revoke",
  input: z.object({ id: clientId }),
  output: client,
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    if (!(await revokeClient(context.accountId, String(args.id)))) return fail("nao_achou");
    const found = await readClient(context.accountId, String(args.id));
    return found ? view(found) : fail("nao_achou");
  },
});

const deleteClientAction = defineAction({
  name: "delete_client",
  description: `Delete a client and its panel link. The locations and their data stay. ${MANAGER}`,
  scope: "write",
  method: "POST",
  path: "/clients/{id}/delete",
  destructive: true,
  input: z.object({ id: clientId }),
  output: z.object({ id: z.string(), deleted: z.literal(true) }),
  async run(context, args) {
    await requireKeyOwner(context, "gerirConta");
    if (!(await deleteClient(context.accountId, String(args.id)))) return fail("nao_achou");
    return { id: String(args.id), deleted: true as const };
  },
});

export const CLIENT_ACTIONS: AccountAction[] = [listClientsAction, createClientAction, updateClientAction, shareClientAction, revokeClientAction, deleteClientAction];
