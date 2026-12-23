import "server-only";

import { z } from "zod";

import { AI_COUNTRIES, GRID_ENGINES, type AiCountry } from "@/features/ai-overview/read";
import { SENTIMENTS } from "@/features/ai-overview/mentions";
import { AI_GRID_SIZES, MAX_PROMPT_LENGTH, aiGridCost, pointViews } from "@/features/ai-grid/model";
import { listAiGridRuns, readAiGrid, runAccountAiGrid, type AiGridRunView } from "@/features/ai-grid/store";
import { MAX_PROMPTS, PROMPT_ITEM, PROMPT_LENGTH } from "@/features/ai-prompts/model";
import { promptResearchOn, readPromptSet, researchAccountPrompts, savePromptSet } from "@/features/ai-prompts/store";
import { SPACING_METERS } from "@/features/grid/lattice";
import { quote } from "@/features/gbp/prices";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { AccountApiError, failure } from "@/features/account-api/failures";
import { requireKeyWriter } from "@/features/account-api/owner";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { accountProfile, fail, gridCenterInput, idempotencyKey, isoDate, keyOf, profileId, profileRef } from "@/features/account-api/shared";

const COUNTRIES = Object.keys(AI_COUNTRIES) as [AiCountry, ...AiCountry[]];
const SPACING_KM = SPACING_METERS.map((m) => m / 1000);

const GRID_ERRORS: Record<string, string> = {
  no_prompt: "prompt needs 3 to 200 characters.",
  no_engine: "engines: send google, ai_mode or both. ChatGPT, Gemini, Claude and Perplexity answer by country, so use run_ai_overview for them.",
  no_position: "The business has no map position yet. Run run_grid once, or send center.",
};

const voice = z.object({ name: z.string(), answers: z.number().describe("Answers that name this business."), percent: z.number().describe("Share of the answers read, 0 to 100."), you: z.boolean().describe("true for the profile's own business.") });

const gridSummary = z.object({
  answers: z.number().describe("Answers read (points times engines that answered)."),
  failed: z.number().describe("Lookups that failed and were not charged."),
  mentioned: z.number().describe("Answers that name the business."),
  shareOfAiVoice: z.number().describe("mentioned / answers, 0 to 100."),
  byEngine: z.array(z.object({ engine: z.enum(GRID_ENGINES), answers: z.number(), mentioned: z.number(), shareOfAiVoice: z.number() })),
  averagePosition: z.number().nullable().describe("Average position among the businesses each answer names, over the answers that name the business."),
  sentiment: z.object({ positive: z.number(), neutral: z.number(), negative: z.number() }).describe("Tone of the sentence that names the business, read with a word list."),
  competitors: z.array(voice).describe("Businesses the answers name, ranked by share of AI voice, the profile included."),
});

const gridRun = z.object({
  id: z.string(),
  prompt: z.string(),
  engines: z.array(z.enum(GRID_ENGINES)),
  country: z.enum(COUNTRIES),
  size: z.number().describe("Points per side: 3 or 5."),
  spacingKm: z.number(),
  center: z.object({ latitude: z.number(), longitude: z.number() }),
  readAt: isoDate,
  scheduled: z.boolean().describe("true when the AI visibility schedule ran it."),
  creditsCharged: z.number(),
  summary: gridSummary,
  points: z.array(
    z.object({
      row: z.number(),
      column: z.number(),
      latitude: z.number(),
      longitude: z.number(),
      bestPosition: z.number().nullable().describe("Best position of the business across engines at this point; null when no answer named it."),
      mentioned: z.number(),
      checked: z.number(),
    }),
  ),
  answers: z.array(
    z.object({
      row: z.number(),
      column: z.number(),
      engine: z.enum(GRID_ENGINES),
      ok: z.boolean().describe("false when the lookup failed and was refunded."),
      hasAnswer: z.boolean(),
      cited: z.boolean(),
      position: z.number().nullable(),
      sentiment: z.enum(SENTIMENTS).nullable(),
      sentence: z.string().nullable().describe("The sentence that names the business."),
      mentions: z.array(z.string()).describe("Other businesses the answer names, in order."),
      sources: z.array(z.string()).describe("Domains the answer cites."),
      text: z.string().describe("The answer, cut at 1200 characters."),
    }),
  ),
});

function summaryView(run: AiGridRunView) {
  const s = run.summary;
  return {
    answers: s.answers,
    failed: s.failed,
    mentioned: s.mentioned,
    shareOfAiVoice: s.saiv,
    byEngine: s.byEngine.map((e) => ({ engine: e.engine, answers: e.answers, mentioned: e.mentioned, shareOfAiVoice: e.saiv })),
    averagePosition: s.averagePosition,
    sentiment: s.sentiment,
    competitors: s.competitors,
  };
}

function runView(run: AiGridRunView) {
  return {
    id: run.id,
    prompt: run.prompt,
    engines: run.engines,
    country: run.country,
    size: run.size,
    spacingKm: run.spacing / 1000,
    center: run.center,
    readAt: run.doneAt.toISOString(),
    scheduled: run.scheduled,
    creditsCharged: run.credits,
    summary: summaryView(run),
    points: pointViews(run.cells).map((p) => ({ row: p.row, column: p.column, latitude: p.latitude, longitude: p.longitude, bestPosition: p.best, mentioned: p.mentioned, checked: p.checked })),
    answers: run.cells.map((c) => ({ row: c.row, column: c.column, engine: c.engine, ok: c.ok, hasAnswer: c.hasAnswer, cited: c.cited, position: c.position, sentiment: c.sentiment, sentence: c.sentence, mentions: c.mentions, sources: c.sources, text: c.text })),
  };
}

const runGrid = defineAction({
  name: "run_ai_grid",
  description: `Ask one question from every point of a 3x3 or 5x5 grid around the business (or around center) on Google's AI answer and Google AI Mode, which take a map point, and store the share of AI voice, the position among the businesses named, the tone of the sentence that names the business and the other businesses named. Costs ${priceOf("visaoIaBusca")} per point and engine; lookups that fail are refunded. ${PRICE_NOTE} Read the result with get_ai_grid.`,
  scope: "run",
  method: "POST",
  path: "/ai-grid",
  idempotency: "native",
  input: z.object({
    prompt: z.string().min(3).max(MAX_PROMPT_LENGTH).describe("The question, the way a customer would ask an AI assistant."),
    engines: z.array(z.enum(GRID_ENGINES)).min(1).max(GRID_ENGINES.length).default(["ai_mode"]),
    size: z.coerce.number().int().refine((n) => (AI_GRID_SIZES as readonly number[]).includes(n), "size must be 3 or 5").default(3),
    spacing_km: z.coerce.number().refine((n) => SPACING_KM.includes(n), `spacing_km must be one of ${SPACING_KM.join(", ")}`).default(1),
    country: z.enum(COUNTRIES).default("US").describe("Country and language of the answers."),
    center: gridCenterInput.optional(),
    profile_id: profileId,
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ id: z.string(), answers: z.number(), failed: z.number().describe("Lookups that failed and were not charged."), shareOfAiVoice: z.number(), creditsCharged: z.number(), repeated: z.boolean() }),
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    const engines = [...new Set(args.engines as string[])].filter((e): e is (typeof GRID_ENGINES)[number] => (GRID_ENGINES as readonly string[]).includes(e));
    const size = Number(args.size);
    const result = await runAccountAiGrid(
      context.accountId,
      { prompt: args.prompt, engines, size, spacing: Math.round(Number(args.spacing_km) * 1000), country: args.country, center: args.center ?? null, key: keyOf(args), confirmedCost: aiGridCost(size, engines) },
      profile.id,
    );
    if (result.ok) return { id: result.id, answers: result.answers, failed: result.failed, shareOfAiVoice: result.saiv, creditsCharged: result.charged, repeated: result.repeated };
    if (result.code === "balance") throw failure({ ok: false, codigo: "saldo", saldo: result.balance, custo: result.cost });
    if (result.code === "far_center") return fail("center_too_far");
    if (result.code === "no_profile") return fail("sem_perfil");
    if (result.code === "no_access") return fail("sem_acesso");
    if (result.code === "confirm") return fail("confirmar");
    if (result.code === "api") return fail("api");
    if (GRID_ERRORS[result.code]) throw new AccountApiError(400, "invalid_params", GRID_ERRORS[result.code]!);
    return fail("invalido");
  },
});

const listGrids = defineAction({
  name: "list_ai_grids",
  description: "AI grids read for a profile, newest first: question, engines, size, share of AI voice and date. Read one with get_ai_grid.",
  scope: "read",
  method: "GET",
  path: "/ai-grid",
  input: z.object({ profile_id: profileId }),
  output: z.object({
    profile: profileRef,
    creditsPerPoint: z.number().describe("Price per point and engine, with any running discount."),
    grids: z.array(z.object({ id: z.string(), prompt: z.string(), engines: z.array(z.enum(GRID_ENGINES)), size: z.number(), shareOfAiVoice: z.number(), answers: z.number(), mentioned: z.number(), readAt: isoDate, scheduled: z.boolean() })),
  }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const runs = await listAiGridRuns(accountId, profile.id);
    return {
      profile: { id: profile.id, name: profile.name },
      creditsPerPoint: quote("visaoIaBusca"),
      grids: runs.map((r) => ({ id: r.id, prompt: r.prompt, engines: r.engines, size: r.size, shareOfAiVoice: r.saiv, answers: r.answers, mentioned: r.mentioned, readAt: r.doneAt.toISOString(), scheduled: r.scheduled })),
    };
  },
});

const getGrid = defineAction({
  name: "get_ai_grid",
  description: "One AI grid with every point and answer: share of AI voice overall and per engine, position, tone, the businesses named and their share. Omit id for the newest grid of the profile.",
  scope: "read",
  method: "GET",
  path: "/ai-grid/read",
  input: z.object({ id: z.string().min(1).max(64).optional().describe("Grid id from list_ai_grids."), profile_id: profileId }),
  output: z.object({ grid: gridRun.nullable().describe("null when the profile has no AI grid yet.") }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const id = typeof args.id === "string" ? args.id : (await listAiGridRuns(accountId, profile.id, 1))[0]?.id;
    if (!id) return { grid: null };
    const run = await readAiGrid(accountId, id);
    if (!run || run.profileId !== profile.id) return fail("nao_achou");
    return { grid: runView(run) };
  },
});

const promptsOutput = z.object({
  profile: profileRef,
  prompts: z.array(z.string()),
  source: z.enum(["ai", "manual"]).nullable().describe("ai when the list came from research_ai_prompts, manual after an edit; null when nothing is saved."),
  updatedAt: isoDate.nullable(),
  researchAvailable: z.boolean().describe("false when this server has no AI model for research_ai_prompts."),
  creditsPerResearch: z.number(),
});

async function promptsView(accountId: string, profile: { id: string; name: string }) {
  const set = await readPromptSet(accountId, profile.id);
  return { profile: { id: profile.id, name: profile.name }, prompts: set.prompts, source: set.source, updatedAt: set.updatedAt?.toISOString() ?? null, researchAvailable: await promptResearchOn(), creditsPerResearch: quote(PROMPT_ITEM) };
}

const getPrompts = defineAction({
  name: "get_ai_prompts",
  description: "The saved list of questions people ask AI assistants for this profile, used as inputs for run_ai_overview, the AI visibility schedule and run_ai_grid.",
  scope: "read",
  method: "GET",
  path: "/ai-prompts",
  input: z.object({ profile_id: profileId }),
  output: promptsOutput,
  async run({ accountId }, args) {
    return promptsView(accountId, await accountProfile(accountId, args.profile_id));
  },
});

const savePrompts = defineAction({
  name: "save_ai_prompts",
  description: `Replace the saved list of AI questions of a profile with up to ${MAX_PROMPTS} questions. Repeats and empty lines are dropped. Free.`,
  scope: "write",
  method: "POST",
  path: "/ai-prompts",
  input: z.object({ prompts: z.array(z.string().max(PROMPT_LENGTH)).max(MAX_PROMPTS), profile_id: profileId }),
  output: promptsOutput,
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    await savePromptSet(context.accountId, profile.id, args.prompts as string[]);
    return promptsView(context.accountId, profile);
  },
});

const researchPrompts = defineAction({
  name: "research_ai_prompts",
  description: `Write about 20 questions people ask AI assistants for this business, from its categories, services, city and tracked keywords, in the chosen language, and save them as the profile's list (replacing it). Costs ${priceOf(PROMPT_ITEM)}, the price of one AI draft; refunded when the model fails. ${PRICE_NOTE}`,
  scope: "run",
  method: "POST",
  path: "/ai-prompts/research",
  idempotency: "native",
  input: z.object({ language: z.enum(["en", "pt-BR", "es"]).default("en").describe("Language of the questions."), profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ prompts: z.array(z.string()), creditsCharged: z.number() }),
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    const result = await researchAccountPrompts(context.accountId, keyOf(args), args.language === "pt-BR" || args.language === "es" ? args.language : "en", profile.id);
    if (result.ok) return { prompts: result.prompts, creditsCharged: result.charged };
    if (result.code === "off") return fail("post_off");
    if (result.code === "balance") return fail("saldo");
    if (result.code === "repeat") return fail("post_repeat");
    if (result.code === "no_profile") return fail("sem_perfil");
    if (result.code === "ai") return fail("ia");
    return fail("invalido");
  },
});

export const AI_VISIBILITY_ACTIONS: AccountAction[] = [runGrid, listGrids, getGrid, getPrompts, savePrompts, researchPrompts];
