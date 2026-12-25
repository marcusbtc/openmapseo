import "server-only";

import { randomBytes } from "node:crypto";

import { z } from "zod";

import { readSavedBrand } from "@/features/agency/brand";
import { brandForReport } from "@/features/agency/brand-model";
import { mainBusinessId } from "@/features/businesses/main-id";
import { readInput, summarize, type OfferItem, type OfferKind } from "@/features/offers/model";
import { readOffers, removeAccountOffer, saveAccountOffer } from "@/features/offers/store";
import type { TeamRole } from "@/platform/auth/roles";
import { readTeam } from "@/features/team/team";
import { prisma } from "@/platform/db/prisma";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError } from "@/features/account-api/failures";
import { mergeOffer } from "@/features/account-api/offer-merge";
import { fail, idempotencyKey, isoDate, unwrapOffer } from "@/features/account-api/shared";

const itemId = z.string().regex(/^[a-z0-9_-]{1,40}$/i);

const offerInput = z.object({
  id: itemId.optional().describe("Id of an item to change. Omit to add a new one."),
  name: z.string().min(1).max(200).optional().describe("Required to add an item."),
  description: z.string().max(1000).optional().describe("Send an empty string to clear it."),
  price: z.string().max(60).optional().describe("Price as shown to customers, for example $40 or from $25. Send an empty string to clear it."),
  idempotency_key: idempotencyKey,
});

const offer = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  price: z.string(),
  photos: z.number().describe("Photos attached in the app."),
  onGoogle: z.boolean().describe("true when the item is also on the Google listing."),
});

function offerView(item: OfferItem) {
  return { id: item.id, name: item.name, description: item.description, price: item.price, photos: item.photos, onGoogle: item.onGoogle };
}

function offerActions(kind: OfferKind, one: string, many: "products" | "services"): AccountAction[] {
  const summary = z.object({ listed: z.number(), onGoogle: z.number(), offGoogle: z.number(), withoutDescription: z.number() });
  const list = defineAction({
    name: `list_${many}`,
    description: `The ${many} the main business lists in the app, with description, price and whether each is on Google.`,
    scope: "read",
    method: "GET",
    path: `/${many}`,
    input: z.object({}),
    output: many === "products" ? z.object({ summary, products: z.array(offer) }) : z.object({ summary, services: z.array(offer) }),
    async run({ accountId }) {
      const reading = await readOffers(accountId, await mainBusinessId(accountId));
      if (!reading.ok) return fail(reading.erro);
      const items = reading.offers[kind];
      const counted = summarize(items);
      const totals = { listed: counted.listed, onGoogle: counted.onGoogle, offGoogle: counted.offGoogle, withoutDescription: counted.withoutDescription };
      return many === "products" ? { summary: totals, products: items.map(offerView) } : { summary: totals, services: items.map(offerView) };
    },
  });
  const save = defineAction({
    name: `save_${one}`,
    description: `Add a ${one} to the main business's list in the app, or change one when id is sent. With id, only the fields sent change. Free. Nothing is sent to Google.`,
    scope: "write",
    method: "POST",
    path: `/${many}`,
    idempotency: "replay",
    input: offerInput,
    output: offer,
    async run({ accountId }, args) {
      const id = typeof args.id === "string" ? args.id : null;
      const business = (await mainBusinessId(accountId)) ?? fail("sem_perfil");
      const reading = await readOffers(accountId, business);
      if (!reading.ok) return fail(reading.erro);
      const current = id === null ? null : (reading.offers[kind].find((item) => item.id === id) ?? fail("nao_achado"));
      const merged = mergeOffer(current, args);
      if (!merged) throw new AccountApiError(400, "invalid_params", id === null ? "name: Required to add an item." : "Send at least one of name, description, price.");
      const read = readInput(merged);
      if (!read.ok) return fail(read.erro);
      const newId = randomBytes(8).toString("hex");
      const items = unwrapOffer(await saveAccountOffer(accountId, business, kind, id, read.input, newId));
      const saved = items.find((item) => item.id === (id ?? newId));
      return saved ? offerView(saved) : fail("nao_achado");
    },
  });
  const remove = defineAction({
    name: `delete_${one}`,
    description: `Remove a ${one} from the main business's list in the app. Free. Nothing changes on Google.`,
    scope: "write",
    method: "POST",
    path: `/${many}/{id}/delete`,
    destructive: true,
    input: z.object({ id: itemId }),
    output: z.object({ deleted: z.literal(true), remaining: z.number() }),
    async run({ accountId }, args) {
      const business = (await mainBusinessId(accountId)) ?? fail("sem_perfil");
      const items = unwrapOffer(await removeAccountOffer(accountId, business, kind, String(args.id)));
      return { deleted: true as const, remaining: items.length };
    },
  });
  return [list, save, remove];
}

const ROLE = { dono: "owner", gerente: "manager", analista: "analyst", leitor: "viewer" } as const satisfies Record<TeamRole, string>;
const ROLE_NAMES = ["owner", "manager", "analyst", "viewer"] as const;
const INVITE_STATE = { pendente: "pending", aceito: "accepted", vencido: "expired" } as const;

const listTeamMembers = defineAction({
  name: "list_team_members",
  description: "People with access to the account, their role (owner, manager, analyst or viewer), the profiles a restricted role can see, and open invites. Read only. Owner key only.",
  scope: "read",
  permission: "gerirEquipe",
  method: "GET",
  path: "/team",
  input: z.object({}),
  output: z.object({
    members: z.array(z.object({ id: z.string(), name: z.string().nullable(), email: z.string(), role: z.enum(ROLE_NAMES), profileIds: z.array(z.string()).describe("Profiles a restricted role can see. Empty for every profile."), since: isoDate })),
    invites: z.array(z.object({ id: z.string(), email: z.string(), role: z.enum(ROLE_NAMES), profileIds: z.array(z.string()), state: z.enum(["pending", "accepted", "expired"]), expiresAt: isoDate })),
  }),
  async run({ accountId }) {
    const team = await readTeam(accountId);
    return {
      members: team.members.map((m) => ({ id: m.id, name: m.name, email: m.email, role: ROLE[m.role], profileIds: m.profiles, since: m.since.toISOString() })),
      invites: team.invites.map((i) => ({ id: i.id, email: i.email, role: ROLE[i.role], profileIds: i.profiles, state: INVITE_STATE[i.state], expiresAt: i.expiresAt.toISOString() })),
    };
  },
});

const getBrand = defineAction({
  name: "get_brand",
  description: "Brand used on client reports: name, logo, colour, contact details and footer. Read only.",
  scope: "read",
  method: "GET",
  path: "/brand",
  input: z.object({}),
  output: z.object({
    customized: z.boolean().describe("false when the account still uses the default brand."),
    name: z.string(),
    logoUrl: z.string().nullable(),
    color: z.string().describe("Hex colour."),
    site: z.string().nullable(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    footer: z.string(),
    showsOpenMapSeo: z.boolean(),
  }),
  async run({ accountId }) {
    const [saved, account] = await Promise.all([readSavedBrand(accountId), prisma.account.findUnique({ where: { id: accountId }, select: { name: true } })]);
    const brand = brandForReport(saved, account?.name ?? null);
    return { customized: !brand.defaultValue, name: brand.nome, logoUrl: brand.logoUrl, color: brand.cor, site: brand.site, email: brand.email, phone: brand.telefone, footer: brand.rodape, showsOpenMapSeo: brand.showOpenMap };
  },
});

export const CATALOG_ACTIONS: AccountAction[] = [...offerActions("products", "product", "products"), ...offerActions("services", "service", "services"), listTeamMembers, getBrand];
