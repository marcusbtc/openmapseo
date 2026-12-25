import "server-only";

import { z } from "zod";

import type { CheckOutcome } from "@/features/citations/check";
import { readCitationsState, verifyAccountCitations } from "@/features/citations/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { charge, idempotencyKey, isoDate, keyOf, profileId, profileOrMain, profileRef, unwrap } from "@/features/account-api/shared";

const PHONE_MATCH = { confere: "match", diferente: "different", ausente: "missing" } as const;
const ADDRESS_MATCH = { confere: "match", ausente: "missing" } as const;
const CITATION_SOURCE = { pagina: "page", trecho: "snippet" } as const;
const CITATION_STATE = { consistente: "consistent", divergente: "mismatched", incompleta: "incomplete" } as const;

const nap = z.object({ name: z.string(), address: z.string().nullable(), phone: z.string().nullable(), city: z.string().nullable() }).describe("Name, address and phone the directories are compared with.");

const citationCheck = z.object({
  readAt: isoDate,
  country: z.string(),
  nap,
  citations: z.array(
    z.object({
      directory: z.string().describe("Directory id."),
      directoryName: z.string(),
      url: z.string(),
      title: z.string(),
      nameMatches: z.boolean(),
      phone: z.enum(["match", "different", "missing"]),
      address: z.enum(["match", "missing"]),
      source: z.enum(["page", "snippet"]).describe("Whether the listing page or only the search snippet was read."),
      state: z.enum(["consistent", "mismatched", "incomplete"]),
    }),
  ),
  missing: z.array(z.object({ directory: z.string(), name: z.string(), signupUrl: z.string() })).describe("Directories where the business was not found."),
  totalDirectories: z.number(),
  consistency: z.number().nullable().describe("Share of citations that match, 0 to 100."),
});

function citationView(readAt: Date, result: CheckOutcome) {
  return {
    readAt: readAt.toISOString(),
    country: result.country,
    nap: { name: result.nap.name, address: result.nap.address, phone: result.nap.phone, city: result.nap.city },
    citations: result.citations.map((c) => ({ directory: c.directory, directoryName: c.directoryName, url: c.url, title: c.title, nameMatches: c.name, phone: PHONE_MATCH[c.phone], address: ADDRESS_MATCH[c.address], source: CITATION_SOURCE[c.source], state: CITATION_STATE[c.state] })),
    missing: result.missing.map((m) => ({ directory: m.directory, name: m.name, signupUrl: m.signupUrl })),
    totalDirectories: result.totalDirectories,
    consistency: result.consistency,
  };
}

const getCitations = defineAction({
  name: "get_citations",
  description: "Citation checks of a profile: directories where the business is listed, whether name, address and phone match, and directories where it is missing. The last 5 checks, newest first.",
  scope: "read",
  method: "GET",
  path: "/citations",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: profileRef, nap: nap.nullable(), checks: z.array(citationCheck) }),
  async run({ accountId }, args) {
    const state = await readCitationsState(accountId, await profileOrMain(accountId, args));
    return {
      profile: state.profile ? { id: state.profile.id, name: state.profile.name } : null,
      nap: state.nap ? { name: state.nap.name, address: state.nap.address, phone: state.nap.phone, city: state.nap.city } : null,
      checks: state.checks.slice(0, 5).map((check) => citationView(check.checkedAt, check.result)),
    };
  },
});

const runCitations = defineAction({
  name: "run_citations",
  description: `Check a profile's citations now. Costs ${priceOf("citacoes")}. ${PRICE_NOTE} Read the result with get_citations.`,
  scope: "run",
  method: "POST",
  path: "/citations",
  idempotency: "native",
  input: z.object({ profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ found: z.number().describe("Directories where the business is listed."), mismatched: z.number().describe("Listings whose phone or address differs."), ...charge }),
  async run({ accountId }, args) {
    const done = unwrap(await verifyAccountCitations(accountId, keyOf(args), await profileOrMain(accountId, args)));
    return { found: done.found, mismatched: done.mismatches, creditsCharged: done.charged, repeated: done.repeated };
  },
});

export const CITATION_ACTIONS: AccountAction[] = [getCitations, runCitations];
