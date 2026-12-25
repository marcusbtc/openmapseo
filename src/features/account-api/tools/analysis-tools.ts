import "server-only";

import { z } from "zod";

import { advanceAccountEngine, quotedEngineCost, startAccountEngine } from "@/features/engines/run";
import type { Status } from "@/features/engines/flow";
import type { Motor } from "@/features/engines/prices";
import { listAnalyses } from "@/features/engines/store";
import { readTarget } from "@/features/extension/target";
import { generateFromReadings, requestOf } from "@/features/pre-analysis";
import { BUSINESS_SEARCH_LIMIT } from "@/features/pre-analysis/business-search";
import { resolvePlace, searchAccountBusinesses, writeAccountPreAnalysis } from "@/features/pre-analysis/store";
import { documentBrand } from "@/features/reports/brand/brand";
import { latestAudit, runLimitedAudit } from "@/features/site-audit/run";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { analysisResult, analysisResultView, auditFields, auditView } from "@/features/account-api/analysis-views";
import { AccountApiError } from "@/features/account-api/failures";
import { accountProfile, fail, flag, idempotencyKey, isoDate, isOn, keyOf, profileId, unwrap } from "@/features/account-api/shared";

const ENGINES = { reviews: "avaliacoes", posts: "postagens", hotel: "hotel", categories_keyword: "categorias-palavra", categories_profile: "categorias-perfil" } as const satisfies Record<string, Motor>;
type EngineName = keyof typeof ENGINES;
const ENGINE_NAMES = Object.keys(ENGINES) as [EngineName, ...EngineName[]];
const ENGINE_NAME = Object.fromEntries(Object.entries(ENGINES).map(([name, engine]) => [engine, name])) as Record<Motor, EngineName>;
const STATUS = { rodando: "running", pronta: "ready", falhou: "failed" } as const satisfies Record<Status, string>;
const STATUS_NAMES = ["running", "ready", "failed"] as const;

const analysisSummary = { id: z.string(), kind: z.enum(ENGINE_NAMES), status: z.enum(STATUS_NAMES), credits: z.number(), createdAt: isoDate };

const listAnalysesAction = defineAction({
  name: "list_analyses",
  description: "The latest analyses of the account: review analysis, post analysis, category analysis and hotel reviews, with their status.",
  scope: "read",
  method: "GET",
  path: "/analyses",
  input: z.object({}),
  output: z.object({ analyses: z.array(z.object(analysisSummary)) }),
  async run({ accountId }) {
    const rows = await listAnalyses(accountId);
    return { analyses: rows.map((row) => ({ id: row.id, kind: ENGINE_NAME[row.engine], status: STATUS[row.status], credits: row.credits, createdAt: row.createdAt.toISOString() })) };
  },
});

const getAnalysis = defineAction({
  name: "get_analysis",
  description: "One analysis with its result. While the status is running, call again every few seconds: each call checks whether the data is ready. A failed analysis gives its credits back.",
  scope: "read",
  method: "GET",
  path: "/analyses/{id}",
  input: z.object({ id: z.string().min(1).max(64).describe("Analysis id from run_analysis or list_analyses.") }),
  output: z.object({ ...analysisSummary, result: analysisResult }),
  async run({ accountId }, args) {
    const entry = await advanceAccountEngine(accountId, String(args.id));
    if (!entry) return fail("nao_achou");
    return { id: entry.id, kind: ENGINE_NAME[entry.engine], status: STATUS[entry.status], credits: entry.credits, createdAt: entry.createdAt.toISOString(), result: entry.status === "pronta" ? analysisResultView(entry.engine, entry.result) : null };
  },
});

const runAnalysis = defineAction({
  name: "run_analysis",
  description:
    `Analyse any business from its Google Maps link. reviews reads up to limit reviews (${priceOf("avaliacoesPor100")} per 100); posts reads its Google posts (${priceOf("posts")}); categories_profile compares its categories with the businesses around it and categories_keyword does it for a keyword (${priceOf("categoriasPalavra")}); hotel reads hotel reviews (${priceOf("hotelAvaliacoes")}). ${PRICE_NOTE} A result newer than 7 days is reused at no cost. Returns an id; read it with get_analysis.`,
  scope: "run",
  method: "POST",
  path: "/analyses",
  idempotency: "native",
  input: z.object({
    kind: z.enum(ENGINE_NAMES),
    maps_link: z.string().url().max(2000).describe("Google Maps link of the business, the long one with coordinates."),
    keyword: z.string().min(1).max(120).optional().describe("Required for categories_keyword."),
    limit: z.coerce.number().int().min(100).max(1000).optional().describe("Reviews to read for kind reviews, 100 to 1000. Default 1000."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ id: z.string().describe("Analysis id for get_analysis."), status: z.enum(STATUS_NAMES), creditsCharged: z.number(), fromCache: z.boolean().describe("true when a result newer than 7 days was reused at no cost.") }),
  async run({ accountId }, args) {
    const kind = args.kind as EngineName;
    const engine = ENGINES[kind];
    const target = readTarget({
      link: String(args.maps_link),
      ...(typeof args.keyword === "string" ? { q: args.keyword } : {}),
      ...(typeof args.limit === "number" ? { limit: String(args.limit) } : {}),
      ...(kind === "hotel" ? { hotel: "1" } : {}),
      ...(kind === "categories_keyword" ? { mode: "keyword" } : kind === "categories_profile" ? { mode: "profile" } : {}),
    });
    const done = unwrap(await startAccountEngine(accountId, engine, target, keyOf(args), quotedEngineCost(engine, target)));
    return { id: done.id, status: STATUS[done.status], creditsCharged: done.charged, fromCache: done.doCache };
  },
});

const PLACE_ERRORS = {
  invalid: new AccountApiError(400, "invalid_params", "place is not a Google Maps link, a Place ID or a CID."),
  no_id: new AccountApiError(400, "no_place_id", "This Maps link has no business id. Open the business itself on Maps and copy that link, or use find_business with the name and city."),
  unresolved: new AccountApiError(422, "link_unresolved", "The short Maps link did not lead to a business. Open it in a browser and copy the full link, or use find_business."),
} as const;

const runPreAnalysis = defineAction({
  name: "run_pre_analysis",
  description: `Read any business and return a pre-sale score with each profile item rated weak, fair or good. Pass place: a Google Maps link (short maps.app.goo.gl links too), a Place ID or a CID. To start from a business name and city, call find_business first and pass the id of the match you pick. quick costs ${priceOf("preAnaliseRapida")} and reads the listing; full costs ${priceOf("preAnaliseCompleta")} and adds posts, reviews and a comparison with the businesses around it. ${PRICE_NOTE} Set include_pdf to get the PDF as base64.`,
  scope: "run",
  method: "POST",
  path: "/pre-analyses",
  idempotency: "native",
  input: z.object({
    place: z.string().min(8).max(2000).optional().describe("Google Maps link, Place ID or CID of the business."),
    place_id: z.string().regex(/^[A-Za-z0-9_-]{8,200}$/).optional().describe("Google Place ID or CID of the business. Kept for older clients; use place."),
    depth: z.enum(["quick", "full"]).default("quick"),
    hide_pending: flag.describe("true to leave pending items out of the PDF."),
    include_pdf: flag.describe("true to return the PDF as base64 in pdfBase64."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    creditsCharged: z.number(),
    preAnalysisId: z.string().nullable().describe("Pass it to get_present_link as pre_analysis_id. null when the reading was not stored."),
    name: z.string(),
    category: z.string(),
    address: z.string(),
    rating: z.string().describe("Rating and review count as text."),
    claimed: z.string().describe("Whether the profile is claimed, as text."),
    score: z.number().describe("0 to 100: the average of every item, weak 0, fair 50, good 100."),
    checklist: z.array(z.object({ label: z.string(), ready: z.boolean().describe("true when level is good."), level: z.enum(["weak", "fair", "good"]), detail: z.string() })),
    posts: z.string().nullable().describe("One-line summary. null for depth quick."),
    reviews: z.string().nullable().describe("One-line summary. null for depth quick."),
    competitors: z.string().nullable().describe("One-line summary. null for depth quick."),
    fileName: z.string(),
    pdfBase64: z.string().optional().describe("Only when include_pdf is true."),
  }),
  async run({ accountId }, args) {
    const typed = typeof args.place === "string" ? args.place : typeof args.place_id === "string" ? args.place_id : null;
    if (!typed) throw new AccountApiError(400, "invalid_params", "Send place: a Google Maps link, a Place ID or a CID.");
    const place = await resolvePlace(typed);
    if (!place.ok) throw PLACE_ERRORS[place.code];
    const request = requestOf({ placeId: place.id, profundidade: args.depth === "full" ? "completa" : "rapida", esconderPendencias: isOn(args.hide_pending) });
    if (!request.ok) throw new AccountApiError(400, "invalid_params", request.message);
    const done = unwrap(
      await writeAccountPreAnalysis(accountId, request.pedido, keyOf(args), "en", async (readings) => generateFromReadings(request.pedido, readings, isOn(args.include_pdf) ? await documentBrand(accountId) : undefined)),
    );
    const view = done.document.view;
    return {
      creditsCharged: done.charged,
      preAnalysisId: done.snapshotId,
      name: view.name,
      category: view.category,
      address: view.address,
      rating: view.rating,
      claimed: view.claimedText,
      score: view.score.value,
      checklist: view.checklist.map((item) => ({ label: item.label, ready: item.state === "pronto", level: item.level, detail: item.detail })),
      posts: view.postsSummary,
      reviews: view.reviewsSummary,
      competitors: view.competitorsSummary,
      fileName: view.fileName,
      ...(isOn(args.include_pdf) ? { pdfBase64: Buffer.from(done.document.pdf).toString("base64") } : {}),
    };
  },
});

const findBusiness = defineAction({
  name: "find_business",
  description: `Find a business on Google Maps by name and city, to pick the one to pass to run_pre_analysis as place. Returns up to ${BUSINESS_SEARCH_LIMIT} matches. Costs ${priceOf("businessSearch")} when it finds at least one match; an empty search is free. ${PRICE_NOTE}`,
  scope: "run",
  method: "POST",
  path: "/businesses/find",
  idempotency: "native",
  input: z.object({
    name: z.string().min(2).max(120).describe("Business name, or part of it."),
    city: z.string().min(1).max(80),
    country: z.string().regex(/^[A-Z]{2}$/).describe("Two-letter ISO code of the country, such as BR, US or DE. Matches come only from this country."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    creditsCharged: z.number(),
    matches: z.array(
      z.object({
        id: z.string().describe("Place ID, or CID when Google gives no Place ID. Pass it to run_pre_analysis as place."),
        name: z.string(),
        address: z.string(),
        category: z.string(),
        rating: z.number().nullable(),
        reviewCount: z.number(),
      }),
    ),
  }),
  async run({ accountId }, args) {
    const found = await searchAccountBusinesses(accountId, { name: String(args.name), city: String(args.city), country: String(args.country) }, keyOf(args));
    if (found.ok) return { creditsCharged: found.charged, matches: found.matches };
    if (found.code === "balance") throw new AccountApiError(402, "insufficient_credits", `Not enough credits: the search costs ${found.price} and the balance is ${found.balance}.`);
    if (found.code === "no_access") return fail("sem_acesso");
    if (found.code === "api") return fail("api");
    throw new AccountApiError(400, "invalid_params", "name needs at least 2 characters, city cannot be empty and country must be a valid two-letter ISO code.");
  },
});

const getSiteAudit = defineAction({
  name: "get_site_audit",
  description: "The latest audit of a profile's website: score from 0 to 100 and each check with what to fix.",
  scope: "read",
  method: "GET",
  path: "/site-audit",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: z.object({ id: z.string(), name: z.string() }),
    site: z.string().nullable().describe("Website on the profile."),
    audit: z.object({ readAt: isoDate, previousScore: z.number().nullable(), ...auditFields }).nullable().describe("null when the website was never audited."),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const audit = await latestAudit(accountId, profile.id);
    return { profile: { id: profile.id, name: profile.name }, site: profile.site, audit: audit ? { readAt: audit.em.toISOString(), previousScore: audit.anterior, ...auditView(audit.result) } : null };
  },
});

const runSiteAudit = defineAction({
  name: "run_site_audit",
  description: "Audit a profile's website now: reads the home page and a few inner pages and checks them against the profile. Also checks product pages when the site sells online. Free. Once every two minutes.",
  scope: "write",
  method: "POST",
  path: "/site-audit",
  input: z.object({ profile_id: profileId }),
  output: z.object(auditFields),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const done = await runLimitedAudit(accountId, profile.id);
    if (!done.ok) return fail(done.erro);
    return auditView(done.result);
  },
});

export const ANALYSIS_ACTIONS: AccountAction[] = [listAnalysesAction, getAnalysis, runAnalysis, runPreAnalysis, findBusiness, getSiteAudit, runSiteAudit];
