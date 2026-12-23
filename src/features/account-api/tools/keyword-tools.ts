import "server-only";

import { z } from "zod";

import { mainBusinessId } from "@/features/businesses/main-id";
import { INTENTS, type Cluster } from "@/features/keyword-lists/cluster";
import { ITEMS_MAX, LIST_NAME_MAX, keywordListCsv, readCpc, readVolume, type KeywordItem } from "@/features/keyword-lists/model";
import { addListVolumes, clusterListWithAi, createKeywordList, deleteKeywordList, freeClusters, listKeywordLists, readKeywordList, updateKeywordList, type ListDetail, type ListSummary } from "@/features/keyword-lists/store";
import { SUGGESTION_SOURCES, VOLUME_KEYWORDS_MAX } from "@/features/keyword-suggestions/model";
import { keywordIdeas, keywordSuggestions, suggestionVolumes } from "@/features/keyword-suggestions/store";
import { VOLUME_ITEM, VOLUME_READ_MAX } from "@/features/keywords/store";
import { AI_DRAFT_ITEM } from "@/features/posts/ai-drafts";
import { presentHref } from "@/features/present/link";
import { loadDeck } from "@/features/present/store";
import { publicUrl } from "@/platform/config";
import { englishTranslator } from "@/platform/i18n/translator";

import { defineAction, type AccountAction, type AccountContext } from "@/features/account-api/action";
import { AccountApiError, failure } from "@/features/account-api/failures";
import { keyOwner, requireKeyWriter } from "@/features/account-api/owner";
import { priceOf, PRICE_NOTE } from "@/features/account-api/price-text";
import { accountProfile, fail, idempotencyKey, isoDate, keyOf, profileId, profileRef } from "@/features/account-api/shared";

const LANGUAGES = ["en", "pt-BR", "es"] as const;
const keywordText = z.string().min(1).max(80);
const listId = z.string().min(1).max(64).describe("List id from list_keyword_lists.");

const keywordInput = z.union([
  keywordText,
  z
    .object({ keyword: keywordText, volume: z.number().int().min(0).max(1_000_000_000).nullable().optional(), cpc: z.number().min(0).max(100_000).nullable().optional() })
    .strict()
    .describe("A keyword with the monthly searches and CPC you already know."),
]);

function itemsOf(raw: unknown): KeywordItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((row) => (typeof row === "string" ? { keyword: row, volume: null, cpc: null } : { keyword: String((row as { keyword: unknown }).keyword), volume: readVolume((row as { volume?: unknown }).volume ?? null), cpc: readCpc((row as { cpc?: unknown }).cpc ?? null) }));
}

const suggestion = z.object({
  keyword: z.string(),
  source: z.enum(SUGGESTION_SOURCES).describe("category, searchTerm (a search Google showed the profile for), service, product, tracked (already in a grid, campaign or organic rank), list or ai."),
  searches: z.number().nullable().describe("Searches that showed the profile in the stored insights of the last 6 months. null when unknown or hidden by Google."),
  searchesBelow: z.number().nullable().describe("Google hides small counts: the searches were below this number."),
});

const suggestKeywords = defineAction({
  name: "suggest_keywords",
  description: "8 to 12 keyword ideas for a grid or a campaign of a profile, free, from data the account already has: the primary and additional categories, the services and products, the Google searches stored from the insights with their counts, and the keywords already tracked. The business name is left out.",
  scope: "read",
  method: "GET",
  path: "/keywords/suggestions",
  input: z.object({ profile_id: profileId }),
  output: z.object({ profile: profileRef, suggestions: z.array(suggestion) }),
  async run({ accountId }, args) {
    const profile = await accountProfile(accountId, args.profile_id);
    const view = await keywordSuggestions(accountId, profile.id);
    if (!view) return fail("sem_perfil");
    return { profile: { id: profile.id, name: profile.name }, suggestions: view.suggestions.map((s) => ({ keyword: s.keyword, source: s.source, searches: s.searches, searchesBelow: s.below })) };
  },
});

const IDEA_ERRORS: Record<string, AccountApiError> = {
  off: new AccountApiError(503, "not_configured", "AI writing is not configured on this server. Nothing was charged."),
  repeat: new AccountApiError(409, "already_charged", "This idempotency_key was already charged. Send a new one to ask again."),
  ai: new AccountApiError(502, "ai_failed", "The AI gave no usable idea. The credit was returned. Try again."),
};

const suggestKeywordsAi = defineAction({
  name: "suggest_keywords_ai",
  description: `Up to 12 more keyword ideas for a profile, written by AI from its name, category, city and services, leaving out the ones suggest_keywords already gives. Costs ${priceOf(AI_DRAFT_ITEM)} (reviewDraft in get_credits); ${PRICE_NOTE} A failed call is refunded.`,
  scope: "run",
  method: "POST",
  path: "/keywords/suggestions/ai",
  idempotency: "replay",
  input: z.object({ profile_id: profileId, language: z.enum(LANGUAGES).default("en").describe("Language of the ideas."), idempotency_key: idempotencyKey }),
  output: z.object({ profile: z.object({ id: z.string(), name: z.string() }), ideas: z.array(z.string()), creditsCharged: z.number() }),
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    const done = await keywordIdeas(context.accountId, profile.id, String(args.language), keyOf(args));
    if (!done.ok) {
      if (done.error === "balance") return fail("saldo");
      if (done.error === "no_profile") return fail("sem_perfil");
      throw IDEA_ERRORS[done.error] ?? IDEA_ERRORS.ai!;
    }
    return { profile: { id: profile.id, name: profile.name }, ideas: done.ideas.map((i) => i.keyword), creditsCharged: done.charged };
  },
});

const VOLUME_ERRORS: Record<string, AccountApiError> = {
  off: new AccountApiError(503, "not_configured", "This server has no data provider configured for this read. Nothing was charged."),
  empty: new AccountApiError(400, "invalid_params", "None of the keywords can be measured: use letters, digits and spaces, up to 80 characters and 10 words."),
  repeat: new AccountApiError(409, "already_charged", "This idempotency_key was already charged. Send a new one to read again."),
  provider: new AccountApiError(502, "provider_failed", "Google Ads did not answer. The credits were returned. Try again."),
  not_found: new AccountApiError(404, "not_found", "Not found."),
};

function volumeFailure(code: string, balance?: number): never {
  if (code === "balance") throw failure({ ok: false, codigo: "saldo", saldo: balance });
  if (code === "limit" || code === "local" || code === "no_city") return fail(code === "no_city" ? "sem_cidade" : `kw_${code === "limit" ? "limite" : "local"}`);
  throw VOLUME_ERRORS[code] ?? VOLUME_ERRORS.provider!;
}

const volumeRow = z.object({ keyword: z.string(), monthlySearches: z.number().nullable().describe("null when Google Ads has too few searches to show."), cpc: z.number().nullable().describe("Average cost per click in the Google Ads account currency. null when unknown.") });

const getKeywordVolume = defineAction({
  name: "get_keyword_volume",
  description: `Monthly Google Ads search volume and CPC for up to ${VOLUME_KEYWORDS_MAX} keywords, in the city of a profile when Google Ads has it, otherwise the country. One read costs ${priceOf(VOLUME_ITEM)} (keywordVolume in get_credits) whatever the number of keywords; ${PRICE_NOTE} A failed read is refunded and the reads count in the daily keyword limit.`,
  scope: "run",
  method: "POST",
  path: "/keywords/volume",
  idempotency: "replay",
  input: z.object({ keywords: z.array(keywordText).min(1).max(VOLUME_KEYWORDS_MAX), profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ volumeLevel: z.enum(["city", "country"]), keywords: z.array(volumeRow), creditsCharged: z.number() }),
  async run(context, args) {
    const profile = await accountProfile(context.accountId, args.profile_id);
    await requireKeyWriter(context, profile.id);
    const done = await suggestionVolumes(context.accountId, profile.id, (args.keywords as string[]).map(String), keyOf(args));
    if (!done.ok) return volumeFailure(done.code, "balance" in done ? done.balance : undefined);
    return { volumeLevel: done.level, keywords: done.rows.map((r) => ({ keyword: r.keyword, monthlySearches: r.volume, cpc: r.cpc })), creditsCharged: done.charged };
  },
});

const listSummary = z.object({
  id: z.string(),
  name: z.string(),
  profileId: z.string().nullable().describe("Profile the list belongs to. null for a list of the whole account."),
  keywordCount: z.number(),
  withVolume: z.number().describe("Keywords with a known monthly search volume."),
  createdAt: isoDate,
  updatedAt: isoDate,
});

const cluster = z.object({
  name: z.string().describe("Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me."),
  intent: z.enum(INTENTS).describe("urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general."),
  keywords: z.array(z.string()),
  monthlySearches: z.number().describe("Sum of the known monthly searches of the group."),
});

const listDetail = listSummary.extend({
  keywords: z.array(z.object({ keyword: z.string(), monthlySearches: z.number().nullable().describe("null when unknown; 0 when Google Ads showed too few searches."), cpc: z.number().nullable() })),
  clusters: z.array(cluster).describe("Free grouping by shared words, the city and near me. Always up to date."),
  aiClusters: z.object({ clusters: z.array(cluster), language: z.string(), builtAt: isoDate }).nullable().describe("Groups from cluster_keyword_list with method ai. null until it runs, and again after the keywords change."),
  appUrl: z.string().describe("The list in the app, for a signed-in member."),
});

const clusterView = (c: Cluster) => ({ name: c.name, intent: c.intent, keywords: c.keywords, monthlySearches: c.volume });

function summaryView(l: ListSummary) {
  return { id: l.id, name: l.name, profileId: l.profileId, keywordCount: l.count, withVolume: l.withVolume, createdAt: l.createdAt.toISOString(), updatedAt: l.updatedAt.toISOString() };
}

async function detailView(l: ListDetail) {
  return {
    ...summaryView(l),
    keywords: l.items.map((i) => ({ keyword: i.keyword, monthlySearches: i.volume, cpc: i.cpc })),
    clusters: freeClusters(l).map(clusterView),
    aiClusters: l.aiClusters ? { clusters: l.aiClusters.clusters.map(clusterView), language: l.aiClusters.language, builtAt: l.aiClusters.builtAt.toISOString() } : null,
    appUrl: `${await publicUrl()}/app/keyword-lists?list=${encodeURIComponent(l.id)}`,
  };
}

async function visibleProfiles(context: AccountContext): Promise<string[] | null> {
  if (!context.key.createdById) return null;
  const owner = await keyOwner(context);
  return owner?.profiles ?? null;
}

const LIST_ERRORS: Record<string, AccountApiError> = {
  name: new AccountApiError(400, "invalid_params", `name needs 1 to ${LIST_NAME_MAX} characters.`),
  limit: new AccountApiError(409, "limit_reached", "The account already has 50 keyword lists. Delete one first."),
  not_found: new AccountApiError(404, "not_found", "Not found."),
};

function listFailure(code: string): never {
  if (code === "no_profile") return fail("sem_perfil");
  throw LIST_ERRORS[code] ?? LIST_ERRORS.not_found!;
}

const listKeywordListsAction = defineAction({
  name: "list_keyword_lists",
  description: "Saved keyword lists of the account, newest change first, with how many keywords each has. Free.",
  scope: "read",
  method: "GET",
  path: "/keyword-lists",
  input: z.object({}),
  output: z.object({ lists: z.array(listSummary) }),
  async run(context) {
    return { lists: (await listKeywordLists(context.accountId, await visibleProfiles(context))).map(summaryView) };
  },
});

const getKeywordList = defineAction({
  name: "get_keyword_list",
  description: "One keyword list with its keywords, the monthly searches and CPC when known, the free groups by intent, and the AI groups when they were built. Free.",
  scope: "read",
  method: "GET",
  path: "/keyword-lists/{id}",
  input: z.object({ id: listId }),
  output: listDetail,
  async run(context, args) {
    const list = await readKeywordList(context.accountId, String(args.id), await mainBusinessId(context.accountId), await visibleProfiles(context));
    if (!list) return fail("nao_achado");
    return detailView(list);
  },
});

const createKeywordListTool = defineAction({
  name: "create_keyword_list",
  description: `Create a keyword list, optionally tied to a profile and filled with keywords (from research_keywords, suggest_keywords or your own). Up to 50 lists per account and ${ITEMS_MAX} keywords per list; repeats that differ only in case or accents are kept once. Free.`,
  scope: "write",
  method: "POST",
  path: "/keyword-lists",
  idempotency: "replay",
  input: z.object({
    name: z.string().min(1).max(LIST_NAME_MAX),
    profile_id: profileId.describe("Profile id from list_profiles. Omit for a list of the whole account; its volume reads use the main profile's city."),
    keywords: z.array(keywordInput).max(ITEMS_MAX).optional(),
    idempotency_key: idempotencyKey,
  }),
  output: listDetail,
  async run(context, args) {
    const profile = typeof args.profile_id === "string" ? await accountProfile(context.accountId, args.profile_id) : null;
    await requireKeyWriter(context, profile?.id);
    const done = await createKeywordList(context.accountId, await mainBusinessId(context.accountId), { name: args.name, profileId: profile?.id ?? null, items: itemsOf(args.keywords) });
    if (!done.ok) return listFailure(done.code);
    return detailView(done.list);
  },
});

const updateKeywordListTool = defineAction({
  name: "update_keyword_list",
  description: "Rename a keyword list, tie it to another profile, add keywords or remove keywords, in one call. Removing runs before adding. Free.",
  scope: "write",
  method: "POST",
  path: "/keyword-lists/{id}",
  input: z.object({
    id: listId,
    name: z.string().min(1).max(LIST_NAME_MAX).optional(),
    profile_id: profileId.describe("Profile id from list_profiles to tie the list to. Omit to keep the current one."),
    add: z.array(keywordInput).max(ITEMS_MAX).optional(),
    remove: z.array(keywordText).max(ITEMS_MAX).optional().describe("Keywords to take out, matched ignoring case and accents."),
  }),
  output: listDetail.extend({ added: z.number(), skipped: z.number().describe("Keywords left out because the list reached its limit.") }),
  async run(context, args) {
    const profile = typeof args.profile_id === "string" ? await accountProfile(context.accountId, args.profile_id) : null;
    await requireKeyWriter(context, profile?.id);
    const done = await updateKeywordList(
      context.accountId,
      String(args.id),
      await mainBusinessId(context.accountId),
      { name: args.name, ...(profile ? { profileId: profile.id } : {}), add: itemsOf(args.add), remove: Array.isArray(args.remove) ? (args.remove as string[]) : [] },
      await visibleProfiles(context),
    );
    if (!done.ok) return listFailure(done.code);
    return { ...(await detailView(done.list)), added: done.added, skipped: done.skipped };
  },
});

const deleteKeywordListTool = defineAction({
  name: "delete_keyword_list",
  description: "Delete a keyword list and its keywords. It cannot be undone.",
  scope: "write",
  method: "POST",
  path: "/keyword-lists/{id}/delete",
  destructive: true,
  input: z.object({ id: listId }),
  output: z.object({ id: z.string(), deleted: z.boolean() }),
  async run(context, args) {
    await requireKeyWriter(context);
    if (!(await deleteKeywordList(context.accountId, String(args.id), await visibleProfiles(context)))) return fail("nao_achado");
    return { id: String(args.id), deleted: true };
  },
});

const CLUSTER_ERRORS: Record<string, AccountApiError> = {
  empty: new AccountApiError(409, "too_few_keywords", "The list needs at least 2 keywords to group. Nothing was charged."),
  off: new AccountApiError(503, "not_configured", "AI writing is not configured on this server. Use method free. Nothing was charged."),
  repeat: new AccountApiError(409, "already_charged", "This idempotency_key was already charged. Send a new one to group again."),
  ai: new AccountApiError(502, "ai_failed", "The AI could not group the list. The credits were returned. Try again."),
  not_found: new AccountApiError(404, "not_found", "Not found."),
};

const clusterKeywordList = defineAction({
  name: "cluster_keyword_list",
  description: `Group a keyword list into search-intent clusters. method free (default) groups by shared words, the city and near me, the same way every time, at no cost. method ai has the AI name the groups and costs ${priceOf(AI_DRAFT_ITEM)} per 100 keywords (reviewDraft in get_credits); ${PRICE_NOTE} The AI groups are kept until the keywords change, so asking again in the same language is free; a failed call is refunded.`,
  scope: "run",
  method: "POST",
  path: "/keyword-lists/{id}/clusters",
  idempotency: "replay",
  input: z.object({
    id: listId,
    method: z.enum(["free", "ai"]).default("free"),
    language: z.enum(LANGUAGES).default("en").describe("Language of the AI group names."),
    idempotency_key: idempotencyKey,
  }),
  output: z.object({ id: z.string(), method: z.enum(["free", "ai"]), clusters: z.array(cluster), creditsCharged: z.number(), csv: z.string().describe("The list as CSV: keyword, volume, CPC, group and intent.") }),
  async run(context, args) {
    const [perfis, main] = await Promise.all([visibleProfiles(context), mainBusinessId(context.accountId)]);
    const t = englishTranslator("app.keywordLists");
    const csvOf = (list: ListDetail, clusters: Cluster[]) =>
      keywordListCsv(list.items, new Map(clusters.flatMap((c) => c.keywords.map((k) => [k, { cluster: c.name || t("clusterOther"), intent: c.intent }] as const))), { keyword: "keyword", volume: "monthly_searches", cpc: "cpc", cluster: "group", intent: "intent" }, (intent) => intent);
    if (args.method !== "ai") {
      const list = await readKeywordList(context.accountId, String(args.id), main, perfis);
      if (!list) return fail("nao_achado");
      const clusters = freeClusters(list);
      return { id: list.id, method: "free" as const, clusters: clusters.map(clusterView), creditsCharged: 0, csv: csvOf(list, clusters) };
    }
    await requireKeyWriter(context);
    const done = await clusterListWithAi(context.accountId, String(args.id), main, String(args.language), keyOf(args), perfis);
    if (!done.ok) {
      if (done.error === "balance") return fail("saldo");
      throw CLUSTER_ERRORS[done.error] ?? CLUSTER_ERRORS.ai!;
    }
    return { id: done.list.id, method: "ai" as const, clusters: done.clusters.map(clusterView), creditsCharged: done.charged, csv: csvOf(done.list, done.clusters) };
  },
});

const addKeywordListVolume = defineAction({
  name: "add_keyword_list_volume",
  description: `Read the monthly Google Ads search volume and CPC of every keyword in a list (up to ${VOLUME_READ_MAX}) and store them on the list, in the city of the list's profile when Google Ads has it, otherwise the country. One read costs ${priceOf(VOLUME_ITEM)} (keywordVolume in get_credits); ${PRICE_NOTE} A failed read is refunded.`,
  scope: "run",
  method: "POST",
  path: "/keyword-lists/{id}/volume",
  idempotency: "replay",
  input: z.object({ id: listId, idempotency_key: idempotencyKey }),
  output: listDetail.extend({ volumeLevel: z.enum(["city", "country"]), creditsCharged: z.number() }),
  async run(context, args) {
    await requireKeyWriter(context);
    const done = await addListVolumes(context.accountId, String(args.id), await mainBusinessId(context.accountId), keyOf(args), await visibleProfiles(context));
    if (!done.ok) {
      if (done.code === "not_found") return fail("nao_achado");
      return volumeFailure(done.code, "balance" in done ? done.balance : undefined);
    }
    return { ...(await detailView(done.list)), volumeLevel: done.level, creditsCharged: done.charged };
  },
});

const getPresentLink = defineAction({
  name: "get_present_link",
  description: "Link to the full-screen Present mode for a sales call and the slides it shows: the business against its top competitors, health score and top issues, latest rank grid, reviews with the five-star reviews needed to catch up, top 5 actions and, when a proposal exists, its offer. Built from a pre-analysis, a proposal or a profile (the default). The link opens in the app for a signed-in member; arrow keys or a clicker move the slides. Free.",
  scope: "read",
  method: "GET",
  path: "/present-link",
  input: z.object({
    profile_id: profileId,
    pre_analysis_id: z.string().min(1).max(64).optional().describe("preAnalysisId from run_pre_analysis. Takes the place of profile_id."),
    proposal_id: z.string().min(1).max(64).optional().describe("Proposal id from list_proposals. Takes the place of profile_id."),
    language: z.enum(LANGUAGES).default("en").describe("Language of the slides when no proposal sets one."),
  }),
  output: z.object({
    url: z.string(),
    source: z.enum(["profile", "pre_analysis", "proposal"]),
    language: z.enum(LANGUAGES),
    businessName: z.string(),
    slides: z.array(z.enum(["cover", "rivals", "health", "grid", "reviews", "actions", "offer"])).describe("Slides in order. A slide without data is left out."),
  }),
  async run(context, args) {
    const perfis = await visibleProfiles(context);
    const source =
      typeof args.proposal_id === "string"
        ? { kind: "proposal" as const, id: args.proposal_id }
        : typeof args.pre_analysis_id === "string"
          ? { kind: "pre" as const, id: args.pre_analysis_id }
          : { kind: "profile" as const, id: (await accountProfile(context.accountId, args.profile_id)).id };
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(source.id)) return fail("nao_achado");
    const deck = await loadDeck(context.accountId, perfis, source, args.language as (typeof LANGUAGES)[number]);
    if (!deck) return source.kind === "profile" ? fail("sem_perfil") : fail("nao_achado");
    return {
      url: `${await publicUrl()}${presentHref(source)}`,
      source: source.kind === "pre" ? ("pre_analysis" as const) : source.kind,
      language: deck.language,
      businessName: deck.businessName,
      slides: deck.slides.map((s) => s.kind),
    };
  },
});

export const KEYWORD_ACTIONS: AccountAction[] = [
  suggestKeywords,
  suggestKeywordsAi,
  getKeywordVolume,
  listKeywordListsAction,
  getKeywordList,
  createKeywordListTool,
  updateKeywordListTool,
  deleteKeywordListTool,
  clusterKeywordList,
  addKeywordListVolume,
  getPresentLink,
];
