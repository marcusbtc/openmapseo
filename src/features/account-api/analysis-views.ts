import { z } from "zod";

import type { Engine } from "@/features/engines/prices";
import type { AuditResult, CheckId, CheckResult, CheckState, Problem } from "@/features/site-audit/analyze";

type Obj = Record<string, unknown>;

const obj = (value: unknown): Obj => (value && typeof value === "object" && !Array.isArray(value) ? (value as Obj) : {});
const list = (value: unknown): Obj[] => (Array.isArray(value) ? value.map(obj) : []);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const count = (value: unknown): number => num(value) ?? 0;
const str = (value: unknown): string | null => (typeof value === "string" ? value : null);
const text = (value: unknown): string => str(value) ?? "";
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : []);

const STARS = ["1", "2", "3", "4", "5"] as const;

const reviewsResult = z.object({
  name: z.string().nullable(),
  rating: z.number().nullable(),
  total: z.number().describe("Reviews the business has on Google."),
  collected: z.number().describe("Reviews read for this analysis."),
  byStars: z.object({ "1": z.number(), "2": z.number(), "3": z.number(), "4": z.number(), "5": z.number() }),
  byMonth: z.array(z.object({ month: z.string().describe("YYYY-MM."), count: z.number(), average: z.number() })),
  answered: z.number().describe("Reviews with an owner reply."),
  medianReplyDays: z.number().nullable(),
  withText: z.number(),
  localGuides: z.number(),
  withPhotos: z.number(),
  terms: z.array(z.object({ term: z.string(), count: z.number() })).describe("Words that come up most in the reviews."),
}).describe("kind is reviews");

function reviewsView(raw: unknown): z.input<typeof reviewsResult> {
  const r = obj(raw);
  const stars = obj(r.porEstrela);
  return {
    name: str(r.nome),
    rating: num(r.nota),
    total: count(r.total),
    collected: count(r.coletadas),
    byStars: Object.fromEntries(STARS.map((star) => [star, count(stars[star])])) as Record<(typeof STARS)[number], number>,
    byMonth: list(r.porMes).map((m) => ({ month: text(m.mes), count: count(m.n), average: count(m.media) })),
    answered: count(r.respondidas),
    medianReplyDays: num(r.tempoRespostaDias),
    withText: count(r.comTexto),
    localGuides: count(r.localGuides),
    withPhotos: count(r.comFotos),
    terms: list(r.termos).map((t) => ({ term: text(t.termo), count: count(t.n) })),
  };
}

const postsResult = z.object({
  name: z.string().nullable(),
  total: z.number(),
  byMonth: z.array(z.object({ month: z.string().describe("YYYY-MM."), count: z.number() })),
  buttons: z.array(z.object({ label: z.string().describe("Button text as shown on Google, or none."), count: z.number() })),
  withImage: z.number(),
  daysSinceLastPost: z.number().nullable().describe("null when the business has no dated post."),
  averageIntervalDays: z.number().nullable(),
  latest: z.array(z.object({ date: z.string().nullable(), text: z.string(), button: z.string(), buttonUrl: z.string().nullable(), imageUrl: z.string().nullable(), link: z.string().nullable() })),
}).describe("kind is posts");

function postsView(raw: unknown): z.input<typeof postsResult> {
  const r = obj(raw);
  const days = num(r.diasSemPostar);
  return {
    name: str(r.nome),
    total: count(r.total),
    byMonth: list(r.porMes).map((m) => ({ month: text(m.mes), count: count(m.n) })),
    buttons: list(r.ctas).map((c) => ({ label: text(c.tipo), count: count(c.n) })),
    withImage: count(r.withImage),
    daysSinceLastPost: days === null || days < 0 ? null : days,
    averageIntervalDays: num(r.intervaloMedioDias),
    latest: list(r.ultimas).map((p) => ({ date: str(p.data), text: text(p.texto), button: text(p.cta), buttonUrl: str(p.ctaUrl), imageUrl: str(p.imagem), link: str(p.link) })),
  };
}

const hotelResult = z.object({
  name: z.string().nullable(),
  stars: z.number().nullable().describe("Hotel class."),
  rating: z.number().nullable(),
  reviewCount: z.number().nullable(),
  distribution: z.array(z.object({ stars: z.number(), share: z.number() })),
  aspects: z.array(z.object({ title: z.string(), positive: z.number(), negative: z.number(), total: z.number() })),
  otherSites: z.array(z.object({ site: z.string(), rating: z.number().nullable(), votes: z.number().nullable() })),
}).describe("kind is hotel");

function hotelView(raw: unknown): z.input<typeof hotelResult> {
  const r = obj(raw);
  return {
    name: str(r.nome),
    stars: num(r.estrelas),
    rating: num(r.nota),
    reviewCount: num(r.avaliacoes),
    distribution: list(r.distribution).map((d) => ({ stars: count(d.estrelas), share: count(d.parte) })),
    aspects: list(r.aspects).map((a) => ({ title: text(a.titulo), positive: count(a.positivas), negative: count(a.negativas), total: count(a.total) })),
    otherSites: list(r.otherSites).map((o) => ({ site: text(o.site), rating: num(o.nota), votes: num(o.votes) })),
  };
}

const categoriesResult = z.object({
  keyword: z.string().nullable().describe("The keyword searched, for kind categories_keyword."),
  total: z.number().describe("Businesses compared."),
  counts: z.array(z.object({ category: z.string(), primary: z.number(), additional: z.number(), total: z.number() })),
  profile: z.object({ name: z.string().nullable(), primaryCategory: z.string().nullable(), additionalCategories: z.array(z.string()), cid: z.string().nullable() }).nullable(),
  missingCategories: z.array(z.string()).describe("Categories many of the businesses use and the profile does not."),
  competitors: z.array(z.object({ rank: z.number(), name: z.string(), category: z.string().nullable(), rating: z.number().nullable() })),
}).describe("kind is categories_keyword or categories_profile");

function categoriesView(raw: unknown): z.input<typeof categoriesResult> {
  const r = obj(raw);
  const profile = r.perfil ? obj(r.perfil) : null;
  return {
    keyword: str(r.palavra),
    total: count(r.total),
    counts: list(r.counts).map((c) => ({ category: text(c.categoria), primary: count(c.principal), additional: count(c.adicional), total: count(c.total) })),
    profile: profile ? { name: str(profile.nome), primaryCategory: str(profile.principal), additionalCategories: strings(profile.extras), cid: str(profile.cid) } : null,
    missingCategories: strings(r.faltam),
    competitors: list(r.concorrentes).map((c) => ({ rank: count(c.posicao), name: text(c.nome), category: str(c.categoria), rating: num(c.nota) })),
  };
}

export const analysisResult = z
  .union([reviewsResult, postsResult, hotelResult, categoriesResult])
  .nullable()
  .describe("null until status is ready. The shape depends on kind: reviews, posts, hotel, or categories_keyword and categories_profile.");

export function analysisResultView(engine: Engine, raw: unknown): z.input<typeof analysisResult> {
  if (raw === null || raw === undefined) return null;
  switch (engine) {
    case "avaliacoes":
      return reviewsView(raw);
    case "postagens":
      return postsView(raw);
    case "hotel":
      return hotelView(raw);
    case "categorias-palavra":
    case "categorias-perfil":
      return categoriesView(raw);
  }
}

const CHECK_STATE = { ok: "ok", parcial: "partial", falta: "missing", sem_dados: "no_data" } as const satisfies Record<CheckState, string>;

const PROBLEM = {
  quebrada: "broken",
  noindex: "noindex",
  sem_titulo: "missing_title",
  sem_descricao: "missing_description",
  sem_h1: "missing_h1",
  sem_viewport: "missing_viewport",
  lenta: "slow",
  sem_https: "no_https",
} as const satisfies Record<Problem, string>;

const snake = (code: string) => code.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`);

export const auditFields = {
  site: z.string(),
  score: z.number().describe("0 to 100."),
  checks: z.array(
    z.object({
      id: z.enum(["nap", "schema", "map", "services", "speed", "https"]),
      state: z.enum(["ok", "partial", "missing", "no_data"]),
      code: z.string().describe("What was found, for example nap_ok, schema_missing or map_link_only."),
      values: z.record(z.string(), z.union([z.string(), z.number()])).optional().describe("Numbers behind the code, when there are any."),
    }),
  ),
  pages: z.array(z.object({ url: z.string(), problems: z.array(z.enum(["broken", "noindex", "missing_title", "missing_description", "missing_h1", "missing_viewport", "slow", "no_https"])) })).describe("Pages with a problem."),
  speed: z
    .union([z.object({ source: z.literal("pagespeed"), score: z.number(), lcpMs: z.number().nullable() }).describe("source is pagespeed"), z.object({ source: z.literal("load_time"), ms: z.number() }).describe("source is load_time")])
    .nullable()
    .describe("pagespeed is a lab score; load_time is how long the home page took to answer."),
  indexedPages: z.number().nullable().describe("Pages with impressions in Search Console. null when Search Console is not connected."),
  toFix: z.number().describe("Checks and page problems left to fix."),
  onlineStore: z
    .object({
      score: z.number(),
      products: z.number(),
      checks: z.array(z.object({ id: z.string(), state: z.string(), code: z.string(), values: z.record(z.string(), z.any()).optional() })),
    })
    .nullable()
    .describe("The site as an online store. null when no product was found."),
};

function checkView<Id extends CheckId>(check: CheckResult<Id>) {
  return { id: check.id, state: CHECK_STATE[check.state], code: snake(check.detail), ...(check.values ? { values: check.values } : {}) };
}

export function auditView(result: AuditResult) {
  return {
    site: result.site,
    score: result.score,
    checks: result.checks.map(checkView),
    pages: result.pages.map((page) => ({ url: page.url, problems: page.problems.map((problem) => PROBLEM[problem]) })),
    speed: result.speed === null ? null : result.speed.source === "psi" ? { source: "pagespeed" as const, score: result.speed.score, lcpMs: result.speed.lcpMs } : { source: "load_time" as const, ms: result.speed.ms },
    indexedPages: result.indexed,
    toFix: result.toFix,
    onlineStore: result.shop ? { score: result.shop.score, products: result.shop.products, checks: result.shop.checks.map(checkView) } : null,
  };
}
