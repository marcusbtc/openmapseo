import "server-only";

import { z } from "zod";

import { advanceAccountEngine, quotedEngineCost, startAccountEngine } from "@/features/engines/run";
import type { Status } from "@/features/engines/flow";
import type { Motor } from "@/features/engines/prices";
import { listAnalyses } from "@/features/engines/store";
import { readTarget } from "@/features/extension/target";
import { gerarDeLeituras, pedidoDe } from "@/features/pre-analysis";
import { readAccountPreAnalysis } from "@/features/pre-analysis/store";
import { documentBrand } from "@/features/reports/brand";
import { latestAudit, runLimitedAudit } from "@/features/site-audit/run";

import { defineAction, type AccountAction } from "./action";
import { PRICE_NOTE, priceOf } from "./price-text";
import { analysisResult, analysisResultView, auditFields, auditView } from "./analysis-views";
import { AccountApiError } from "./failures";
import { accountProfile, fail, flag, idempotencyKey, isoDate, isOn, keyOf, profileId, unwrap } from "./shared";

const ENGINES = { reviews: "avaliacoes", posts: "postagens", hotel: "hotel", categories_keyword: "categorias-palavra", categories_profile: "categorias-perfil" } as const satisfies Record<string, Motor>;
type EngineName = keyof typeof ENGINES;
const ENGINE_NAMES = Object.keys(ENGINES) as [EngineName, ...EngineName[]];
const ENGINE_NAME = Object.fromEntries(Object.entries(ENGINES).map(([name, motor]) => [motor, name])) as Record<Motor, EngineName>;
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
    const motor = ENGINES[kind];
    const target = readTarget({
      link: String(args.maps_link),
      ...(typeof args.keyword === "string" ? { q: args.keyword } : {}),
      ...(typeof args.limit === "number" ? { limit: String(args.limit) } : {}),
      ...(kind === "hotel" ? { hotel: "1" } : {}),
      ...(kind === "categories_keyword" ? { mode: "keyword" } : kind === "categories_profile" ? { mode: "profile" } : {}),
    });
    const done = unwrap(await startAccountEngine(accountId, motor, target, keyOf(args), quotedEngineCost(motor, target)));
    return { id: done.id, status: STATUS[done.status], creditsCharged: done.charged, fromCache: done.doCache };
  },
});

const runPreAnalysis = defineAction({
  name: "run_pre_analysis",
  description: `Read any business by its Google Place ID and return a pre-sale checklist of what its profile is missing. quick costs ${priceOf("preAnaliseRapida")} and reads the listing; full costs ${priceOf("preAnaliseCompleta")} and adds posts, reviews and competitors. ${PRICE_NOTE} Set include_pdf to get the PDF as base64.`,
  scope: "run",
  method: "POST",
  path: "/pre-analyses",
  idempotency: "native",
  input: z.object({
    place_id: z.string().regex(/^[A-Za-z0-9_-]{8,200}$/).describe("Google Place ID of the business."),
    depth: z.enum(["quick", "full"]).default("quick"),
    hide_pending: flag.describe("true to leave pending items out of the PDF."),
    include_pdf: flag.describe("true to return the PDF as base64 in pdfBase64."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({
    creditsCharged: z.number(),
    name: z.string(),
    category: z.string(),
    address: z.string(),
    rating: z.string().describe("Rating and review count as text."),
    claimed: z.string().describe("Whether the profile is claimed, as text."),
    checklist: z.array(z.object({ label: z.string(), ready: z.boolean(), detail: z.string() })),
    posts: z.string().nullable().describe("One-line summary. null for depth quick."),
    reviews: z.string().nullable().describe("One-line summary. null for depth quick."),
    competitors: z.string().nullable().describe("One-line summary. null for depth quick."),
    fileName: z.string(),
    pdfBase64: z.string().optional().describe("Only when include_pdf is true."),
  }),
  async run({ accountId }, args) {
    const request = pedidoDe({ placeId: args.place_id, profundidade: args.depth === "full" ? "completa" : "rapida", esconderPendencias: isOn(args.hide_pending) });
    if (!request.ok) throw new AccountApiError(400, "invalid_params", request.mensagem);
    const done = unwrap(await readAccountPreAnalysis(accountId, request.pedido, keyOf(args), "en"));
    const generated = gerarDeLeituras(request.pedido, done.readings, isOn(args.include_pdf) ? await documentBrand(accountId) : undefined);
    const view = generated.vista;
    return {
      creditsCharged: done.charged,
      name: view.nome,
      category: view.categoria,
      address: view.endereco,
      rating: view.nota,
      claimed: view.reivindicado,
      checklist: view.checklist.map((item) => ({ label: item.rotulo, ready: item.estado === "pronto", detail: item.detalhe })),
      posts: view.postsSummary,
      reviews: view.reviewsSummary,
      competitors: view.competitorsSummary,
      fileName: view.fileName,
      ...(isOn(args.include_pdf) ? { pdfBase64: Buffer.from(generated.pdf).toString("base64") } : {}),
    };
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
  description: "Audit a profile's website now: reads the home page and a few inner pages and checks them against the profile. Free. Once every two minutes.",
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

export const ANALYSIS_ACTIONS: AccountAction[] = [listAnalysesAction, getAnalysis, runAnalysis, runPreAnalysis, getSiteAudit, runSiteAudit];
