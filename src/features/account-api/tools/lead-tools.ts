import "server-only";

import { z } from "zod";

import { executeSearch, listSearches, readSearch } from "@/features/leads/run";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { failure } from "@/features/account-api/failures";
import { charge, idempotencyKey, isoDate, leadSearchKey } from "@/features/account-api/shared";

const leadBusiness = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  address: z.string(),
  phone: z.string(),
  site: z.string(),
  rating: z.number().nullable(),
  reviewCount: z.number(),
  claimed: z.boolean().nullable(),
  placeId: z.string().nullable(),
  mapsLink: z.string(),
});

const listLeadSearches = defineAction({
  name: "list_lead_searches",
  description: "The latest lead searches of the account, including Google Maps lists sent from the Chrome extension.",
  scope: "read",
  method: "GET",
  path: "/lead-searches",
  input: z.object({}),
  output: z.object({
    searches: z.array(
      z.object({
        id: z.string(),
        term: z.string(),
        city: z.string(),
        country: z.string().nullable(),
        found: z.number().describe("Businesses Google Maps had."),
        returned: z.number().describe("Businesses stored in the search."),
        credits: z.number(),
        source: z.enum(["search", "extension"]).describe("search: a paid lead search. extension: a Google Maps result list sent free from the Chrome extension."),
        createdAt: isoDate,
      }),
    ),
  }),
  async run({ accountId }) {
    const searches = await listSearches(accountId);
    return { searches: searches.map((s) => ({ id: s.id, term: s.term, city: s.city, country: s.country, found: s.found, returned: s.refunded, credits: s.cost, source: s.source, createdAt: s.createdAt })) };
  },
});

const getLeadSearch = defineAction({
  name: "get_lead_search",
  description: "The businesses found by one lead search.",
  scope: "read",
  method: "GET",
  path: "/lead-searches/{id}",
  input: z.object({ id: z.string().min(1).max(64).describe("Search id from list_lead_searches or run_lead_search.") }),
  output: z.object({ items: z.array(leadBusiness) }),
  async run({ accountId }, args) {
    const items = await readSearch(accountId, String(args.id));
    if (!items) throw failure({ ok: false, codigo: "nao_achou" });
    return { items };
  },
});

const runLeadSearch = defineAction({
  name: "run_lead_search",
  description: `Search businesses by term and city on Google Maps. Costs ${priceOf("leads")}; part comes back when few are found. ${PRICE_NOTE} A repeated idempotency_key returns the stored search at no cost.`,
  scope: "run",
  method: "POST",
  path: "/lead-searches",
  idempotency: "native",
  input: z.object({
    term: z.string().min(1).max(80).describe("What the business is, for example dentist."),
    city: z.string().min(1).max(60),
    country: z.string().regex(/^[A-Za-z]{2}$/).describe("Two-letter country code, for example BR."),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    searchId: z.string().nullable().describe("Id for get_lead_search. null when nothing was found."),
    found: z.number(),
    truncated: z.boolean().describe("true when Google Maps had more businesses than limit."),
    balance: z.number().nullable(),
    items: z.array(leadBusiness),
    ...charge,
  }),
  async run({ accountId }, args) {
    const result = await executeSearch(accountId, { term: args.term, city: args.city, country: String(args.country).toUpperCase(), limite: Number(args.limit), chave: leadSearchKey(args) });
    if (!result.ok) throw failure({ ok: false, codigo: result.erro, saldo: result.balance });
    return { searchId: result.searchId, found: result.found, truncated: result.truncated, balance: result.balance, items: result.items, creditsCharged: result.cost, repeated: result.repeated };
  },
});

export const LEAD_ACTIONS: AccountAction[] = [listLeadSearches, getLeadSearch, runLeadSearch];
