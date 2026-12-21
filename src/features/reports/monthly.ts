import type { ReviewsResult, PostsResult } from "@/features/engines/analyses";
import { isoDay, totals, type Serie, type Term } from "@/platform/google-business/performance-api";
import type { ItemState, IdItem } from "@/features/health/health";
import { DEFAULT_LEVEL, storedLevel, top3Percent, type GridLevel } from "@/features/grid/model";
import { gridMetrics, roundMetric } from "@/features/grid/metrics";

import { textColor } from "./brand-base";
import { formatDate } from "@/platform/i18n/dates";

export const REPORT_LANGUAGES = ["pt-BR", "en", "es"] as const;
export type ReportLanguage = (typeof REPORT_LANGUAGES)[number];

export function isLanguage(v: unknown): v is ReportLanguage {
  return typeof v === "string" && (REPORT_LANGUAGES as readonly string[]).includes(v);
}

const MAX_EMAILS = 10;
export const DAY_MIN = 1;
export const DAY_MAX = 28;
const SEND_HOUR_UTC = 12;

const PERIOD = /^(\d{4})-(0[1-9]|1[0-2])$/;

function isPeriod(v: unknown): v is string {
  return typeof v === "string" && PERIOD.test(v);
}

export function periodOf(d: Date): string {
  return d.toISOString().slice(0, 7);
}

export function previousPeriod(d: Date): string {
  return periodOf(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)));
}

export function nextPeriod(period: string): string {
  return periodOf(periodBounds(period).fim);
}

export function periodBounds(period: string): { inicio: Date; fim: Date } {
  const m = PERIOD.exec(period);
  if (!m) throw new Error(`invalid period: ${period}`);
  const year = Number(m[1]);
  const mes = Number(m[2]) - 1;
  return { inicio: new Date(Date.UTC(year, mes, 1)), fim: new Date(Date.UTC(year, mes + 1, 1)) };
}

export function nextSend(day: number, after: Date): Date {
  const d = Math.min(DAY_MAX, Math.max(DAY_MIN, Math.trunc(day)));
  const inThis = new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth(), d, SEND_HOUR_UTC));
  if (inThis.getTime() > after.getTime()) return inThis;
  return new Date(Date.UTC(after.getUTCFullYear(), after.getUTCMonth() + 1, d, SEND_HOUR_UTC));
}

const EMAIL = /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]{2,}$/;

export type EmailsResult = { ok: true; emails: string[] } | { ok: false; erro: "vazio" | "invalido" | "muitos" };

export function readEmails(text: unknown): EmailsResult {
  const parts = String(text ?? "")
    .split(/[\s,;]+/)
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return { ok: false, erro: "vazio" };
  if (parts.some((p) => p.length > 254 || !EMAIL.test(p))) return { ok: false, erro: "invalido" };
  const emails = [...new Set(parts)];
  if (emails.length > MAX_EMAILS) return { ok: false, erro: "muitos" };
  return { ok: true, emails };
}

export function readDay(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n >= DAY_MIN && n <= DAY_MAX ? n : null;
}

export type ReportData = {
  version: 1;
  period: string;
  generatedAt: string;
  partial: boolean;
  client: { name: string; city: string | null; category: string | null; site: string | null };
  health: {
    score: number;
    previous: number | null;
    gaps: number;
    partials: number;
    readingsInMonth: number;
    readAt: string;
  } | null;
  reviews: {
    rating: number | null;
    total: number | null;
    thisMonth: { n: number; average: number } | null;
    answeredPct: number | null;
    responseDays: number | null;
    readAt: string | null;
  } | null;
  posts: {
    thisMonth: number;
    daysWithoutPost: number | null;
    averageGapDays: number | null;
    latest: Array<{ date: string; text: string }>;
    readAt: string;
  } | null;
  grid?: {
    keywords: Array<{
      keyword: string;
      size: number;
      level?: GridLevel;
      average: number;
      inTop3: number;
      total: number;
      previous: number | null;
      readAt: string;
    }>;
  } | null;
  insights?: {
    from: string;
    to: string;
    views: number;
    search: number;
    maps: number;
    calls: number;
    routes: number;
    site: number;
    actions: number;
    previous: { views: number; actions: number } | null;
    terms: string[];
  } | null;
  aiOverview?: {
    checked: number;
    answered: number;
    cited: number;
    siteIsSource: number;
    engines: string[];
    citedQueries: string[];
    previous: { checked: number; cited: number } | null;
    checkedAt: string;
  } | null;
  plan?: PlanStep[];
  rankTracking?: RankTracking;
  aiVisibility?: AiVisibilityReport;
  nextSteps?: NextSteps | null;
};

export type AiGridReportInput = { readAt: Date; prompt: string; saiv: number; competitors: ReadonlyArray<{ name: string; percent: number; answers: number; you: boolean }> };
export type AiVisibilityReport = {
  latest: { prompt: string; saiv: number; readAt: string; competitors: Array<{ name: string; percent: number; you: boolean }> };
  trend: Array<{ readAt: string; saiv: number }>;
};

const AI_TREND_RUNS = 6;
const AI_TOP_NAMED = 3;

export function aiVisibilityOf(runs: readonly AiGridReportInput[], until: Date): AiVisibilityReport | null {
  const before = runs.filter((r) => r.readAt.getTime() < until.getTime()).sort((a, b) => b.readAt.getTime() - a.readAt.getTime());
  const latest = before[0];
  if (!latest) return null;
  const same = before.filter((r) => r.prompt === latest.prompt).slice(0, AI_TREND_RUNS).reverse();
  return {
    latest: { prompt: latest.prompt, saiv: latest.saiv, readAt: latest.readAt.toISOString(), competitors: latest.competitors.slice(0, 5).map((c) => ({ name: c.name, percent: c.percent, you: c.you })) },
    trend: same.map((r) => ({ readAt: r.readAt.toISOString(), saiv: r.saiv })),
  };
}

export type NextSteps = { builtAt: string; actions: Array<{ title: string; detail: string }> };

export type RankRun = { readAt: string; arp: number | null; atrp: number; solv: number; depth: number; total: number; best: number | null; worst: number | null; missing: number };
export type RankKeyword = { keyword: string; latest: RankRun | null; previous: RankRun | null };
export type RankTracking = { keywords: RankKeyword[] };
export type CampaignRunInput = { keyword: string; readAt: Date; ranks: ReadonlyArray<number | null>; depth: number };

export type PlanStep = { key: string; values?: Record<string, string | number> };

export type GridReadingInput = { keyword: string; size: number; shape?: string; level?: string | null; nearAverage: number; inTop3: number; total: number; readAt: Date };
export type AiCheckInput = { round: string; query: string; engine: string; hasAnswer: boolean; cited: boolean; sourceSite: boolean; doneAt: Date };
export type HealthItemInput = { id: IdItem; estado: ItemState; pointsLost: number };

type HealthReadingInput = { readAt: Date; score: number; missing: number; partial: number };
export type EngineReading<T> = { criadaEm: Date; result: T };

export type ReportInput = {
  periodo: string;
  agora: Date;
  perfil: {
    name: string;
    city: string | null;
    category: string | null;
    site: string | null;
    ratingHundredths: number | null;
    reviewCount: number | null;
  };
  readings: HealthReadingInput[];
  avaliacoes: EngineReading<ReviewsResult> | null;
  postagens: EngineReading<PostsResult> | null;
  grades?: GridReadingInput[];
  aiChecks?: AiCheckInput[];
  healthItems?: HealthItemInput[];
  insights?: ReportData["insights"];
  campaigns?: { keywords: readonly string[]; runs: readonly CampaignRunInput[] };
  aiGrids?: readonly AiGridReportInput[];
  nextSteps?: NextSteps | null;
};

const POST_TEXT = 280;
const POSTS_IN_REPORT = 3;
const day = 86_400_000;

function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function buildData(e: ReportInput): ReportData {
  const { inicio, fim } = periodBounds(e.periodo);
  const ate = e.agora.getTime() < fim.getTime() ? e.agora : fim;

  const sorted = [...e.readings].sort((a, b) => a.readAt.getTime() - b.readAt.getTime());
  const untilEnd = sorted.filter((l) => l.readAt.getTime() < ate.getTime());
  const before = sorted.filter((l) => l.readAt.getTime() < inicio.getTime());
  const latest = untilEnd.at(-1);
  const health: ReportData["health"] = latest
    ? {
        score: latest.score,
        previous: latest.readAt.getTime() >= inicio.getTime() ? (before.at(-1)?.score ?? null) : null,
        gaps: latest.missing,
        partials: latest.partial,
        readingsInMonth: untilEnd.filter((l) => l.readAt.getTime() >= inicio.getTime()).length,
        readAt: latest.readAt.toISOString(),
      }
    : null;

  let reviews: ReportData["reviews"] = null;
  const a = e.avaliacoes;
  if (a) {
    const r = a.result;
    const covers = a.criadaEm.getTime() >= inicio.getTime();
    const doMes = covers ? r.porMes.find((m) => m.mes === e.periodo) : undefined;
    reviews = {
      rating: r.nota,
      total: r.total,
      thisMonth: covers ? (doMes ? { n: doMes.n, average: doMes.media } : { n: 0, average: 0 }) : null,
      answeredPct: r.coletadas > 0 ? Math.round((r.respondidas / r.coletadas) * 100) : null,
      responseDays: r.tempoRespostaDias,
      readAt: a.criadaEm.toISOString(),
    };
  } else if (e.perfil.ratingHundredths !== null || e.perfil.reviewCount !== null) {
    reviews = {
      rating: e.perfil.ratingHundredths === null ? null : Math.round(e.perfil.ratingHundredths / 10) / 10,
      total: e.perfil.reviewCount,
      thisMonth: null,
      answeredPct: null,
      responseDays: null,
      readAt: null,
    };
  }

  let posts: ReportData["posts"] = null;
  const p = e.postagens;
  if (p && p.criadaEm.getTime() >= inicio.getTime()) {
    const r = p.result;
    const inPeriod = (data: string | null) => data !== null && data.slice(0, 7) === e.periodo;
    const latestDate = r.ultimas.map((u) => u.data).find((d): d is string => d !== null);
    posts = {
      thisMonth: r.porMes.find((m) => m.mes === e.periodo)?.n ?? 0,
      daysWithoutPost: latestDate ? Math.max(0, Math.floor((ate.getTime() - Date.parse(`${latestDate}T00:00:00Z`)) / day)) : null,
      averageGapDays: r.intervaloMedioDias,
      latest: r.ultimas
        .filter((u) => inPeriod(u.data) && u.texto.trim())
        .slice(0, POSTS_IN_REPORT)
        .map((u) => ({ date: u.data as string, text: truncate(u.texto, POST_TEXT) })),
      readAt: p.criadaEm.toISOString(),
    };
  }

  const grade = gradeDoMes(e.grades ?? [], inicio, ate);
  const aiOverview = monthAiOverview(e.aiChecks ?? [], inicio, ate);
  const insights = e.insights ?? null;
  const aiVisibility = e.aiGrids ? aiVisibilityOf(e.aiGrids, ate) : null;

  return {
    version: 1,
    period: e.periodo,
    generatedAt: e.agora.toISOString(),
    partial: e.agora.getTime() < fim.getTime(),
    client: {
      name: e.perfil.name,
      city: e.perfil.city?.trim() || null,
      category: e.perfil.category?.trim() || null,
      site: e.perfil.site?.trim() || null,
    },
    health: health,
    reviews: reviews,
    posts: posts,
    grid: grade,
    insights,
    aiOverview: aiOverview,
    plan: buildPlan({ health: health, reviews: reviews, posts: posts, grid: grade, aiOverview: aiOverview }, health ? (e.healthItems ?? []) : []),
    ...(e.campaigns ? { rankTracking: rankTrackingOf(e.campaigns.runs, e.campaigns.keywords, ate) } : {}),
    ...(aiVisibility ? { aiVisibility } : {}),
    ...(e.nextSteps?.actions.length ? { nextSteps: e.nextSteps } : {}),
  };
}

const COMPARE_TARGET_MS = 30 * 86_400_000;
const COMPARE_MIN_GAP_MS = 7 * 86_400_000;

function rankRun(input: CampaignRunInput): RankRun {
  const metrics = gridMetrics(input.ranks.map((rank) => ({ rank })), input.depth);
  const found = input.ranks.filter((rank): rank is number => rank !== null && Number.isFinite(rank) && rank >= 1 && rank <= input.depth);
  return {
    readAt: input.readAt.toISOString(),
    arp: roundMetric(metrics.arp),
    atrp: roundMetric(metrics.atrp),
    solv: metrics.solv,
    depth: input.depth,
    total: metrics.total,
    best: found.length ? Math.min(...found) : null,
    worst: found.length ? Math.max(...found) : null,
    missing: metrics.total - metrics.found,
  };
}

function closestEarlier(runs: readonly CampaignRunInput[], latest: CampaignRunInput): CampaignRunInput | null {
  const target = latest.readAt.getTime() - COMPARE_TARGET_MS;
  let best: CampaignRunInput | null = null;
  for (const candidate of runs) {
    if (candidate.readAt.getTime() > latest.readAt.getTime() - COMPARE_MIN_GAP_MS) continue;
    if (!best || Math.abs(candidate.readAt.getTime() - target) < Math.abs(best.readAt.getTime() - target)) best = candidate;
  }
  return best;
}

export function rankTrackingOf(runs: readonly CampaignRunInput[], keywords: readonly string[], until: Date): RankTracking {
  const key = (k: string) => k.trim().toLocaleLowerCase();
  const seen = new Set<string>();
  const out: RankKeyword[] = [];
  for (const keyword of keywords) {
    const k = key(keyword);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    const own = runs.filter((r) => key(r.keyword) === k && r.readAt.getTime() < until.getTime()).sort((a, b) => b.readAt.getTime() - a.readAt.getTime());
    const latest = own[0];
    const previous = latest ? closestEarlier(own, latest) : null;
    out.push({ keyword: keyword.trim(), latest: latest ? rankRun(latest) : null, previous: previous ? rankRun(previous) : null });
  }
  return { keywords: out };
}

const GRIDS_IN_REPORT = 3;
const oneHouse = (n: number) => Math.round(n * 10) / 10;

export function gradeDoMes(grades: readonly GridReadingInput[], start: Date, ate: Date): ReportData["grid"] {
  const sorted = [...grades].sort((a, b) => b.readAt.getTime() - a.readAt.getTime());
  const key = (p: string) => p.trim().toLowerCase();
  const noMes = sorted.filter((g) => g.readAt.getTime() >= start.getTime() && g.readAt.getTime() < ate.getTime());
  const views = new Set<string>();
  const keywords: NonNullable<ReportData["grid"]>["keywords"] = [];
  for (const g of noMes) {
    const k = key(g.keyword);
    if (views.has(k)) continue;
    views.add(k);
    const before = sorted.find((x) => key(x.keyword) === k && x.size === g.size && x.shape === g.shape && x.readAt.getTime() < start.getTime());
    keywords.push({
      keyword: g.keyword.trim(),
      size: g.size,
      ...(storedLevel(g.level) === DEFAULT_LEVEL ? {} : { level: storedLevel(g.level) }),
      average: oneHouse(g.nearAverage),
      inTop3: g.inTop3,
      total: g.total,
      previous: before ? oneHouse(before.nearAverage) : null,
      readAt: g.readAt.toISOString(),
    });
    if (keywords.length === GRIDS_IN_REPORT) break;
  }
  return keywords.length ? { keywords: keywords } : null;
}

const CITED_SEARCHES = 3;

export function monthAiOverview(rows: readonly AiCheckInput[], start: Date, ate: Date): ReportData["aiOverview"] {
  const sorted = [...rows].sort((a, b) => b.doneAt.getTime() - a.doneAt.getTime());
  const latest = sorted.find((l) => l.doneAt.getTime() >= start.getTime() && l.doneAt.getTime() < ate.getTime());
  if (!latest) return null;
  const fromRun = sorted.filter((l) => l.round === latest.round);
  const before = sorted.find((l) => l.doneAt.getTime() < start.getTime() && l.round !== latest.round);
  const fromPrevious = before ? sorted.filter((l) => l.round === before.round) : [];
  const citedSearches = [...new Set(fromRun.filter((l) => l.cited).map((l) => l.query.trim()))].slice(0, CITED_SEARCHES);
  return {
    checked: fromRun.length,
    answered: fromRun.filter((l) => l.hasAnswer).length,
    cited: fromRun.filter((l) => l.cited).length,
    siteIsSource: fromRun.filter((l) => l.sourceSite).length,
    engines: [...new Set(fromRun.map((l) => l.engine))],
    citedQueries: citedSearches.map((b) => truncate(b, 80)),
    previous: fromPrevious.length ? { checked: fromPrevious.length, cited: fromPrevious.filter((l) => l.cited).length } : null,
    checkedAt: fromRun.reduce((max, l) => (l.doneAt > max ? l.doneAt : max), latest.doneAt).toISOString(),
  };
}

const DAY_MS = 86_400_000;

const GOOGLE_DELAY_DAYS = 3;

export function monthWindows(period: string, now: Date): { de: string; ate: string; fromPrevious: string; untilPrevious: string } | null {
  const { inicio, fim } = periodBounds(period);
  const closed = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - GOOGLE_DELAY_DAYS * DAY_MS);
  const lastDay = new Date(Math.min(fim.getTime() - DAY_MS, closed.getTime()));
  if (lastDay.getTime() < inicio.getTime()) return null;
  const days = Math.round((lastDay.getTime() - inicio.getTime()) / DAY_MS) + 1;
  const previousStart = new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth() - 1, 1));
  const previousEnd = new Date(Math.min(inicio.getTime() - DAY_MS, previousStart.getTime() + (days - 1) * DAY_MS));
  return { de: isoDay(inicio), ate: isoDay(lastDay), fromPrevious: isoDay(previousStart), untilPrevious: isoDay(previousEnd) };
}

const TERMS_IN_REPORT = 3;

export function summarizeMonthInsights(serie: Serie, terms: readonly Term[], j: NonNullable<ReturnType<typeof monthWindows>>): NonNullable<ReportData["insights"]> {
  const current = totals(serie, j.de, j.ate);
  const previous = totals(serie, j.fromPrevious, j.untilPrevious);
  return {
    from: j.de,
    to: j.ate,
    views: current.vistas,
    search: current.busca,
    maps: current.maps,
    calls: current.ligacoes,
    routes: current.rotas,
    site: current.site,
    actions: current.acoes,
    previous: previous.vistas > 0 || previous.acoes > 0 ? { views: previous.vistas, actions: previous.acoes } : null,
    terms: terms.slice(0, TERMS_IN_REPORT).map((t) => truncate(t.termo, 80)),
  };
}

const STEPS_MAX = 5;
const HEALTH_ITEMS_IN_PLAN = 2;
const RESPONSE_MIN_PCT = 90;
const POSTS_MES = 4;
const TARGET_GRID = 3;

export function buildPlan(
  d: Pick<ReportData, "health" | "reviews" | "posts" | "grid" | "aiOverview">,
  healthItems: readonly HealthItemInput[],
): PlanStep[] {
  const steps: PlanStep[] = [];
  if (!d.health) steps.push({ key: "readHealth" });
  else {
    const worstItems = healthItems
      .filter((i) => i.estado !== "ok" && i.pointsLost > 0)
      .sort((a, b) => b.pointsLost - a.pointsLost)
      .slice(0, HEALTH_ITEMS_IN_PLAN);
    for (const i of worstItems) steps.push({ key: `health.${i.id}`, values: { points: i.pointsLost } });
    if (worstItems.length === 0 && d.health.gaps + d.health.partials > 0) steps.push({ key: "healthGaps", values: { n: d.health.gaps + d.health.partials } });
  }

  const worst = d.grid?.keywords.filter((p) => p.average > TARGET_GRID).sort((a, b) => b.average - a.average)[0];
  if (worst) steps.push({ key: "grid", values: { keyword: worst.keyword } });

  const a = d.reviews;
  if (a?.answeredPct !== null && a?.answeredPct !== undefined && a.answeredPct < RESPONSE_MIN_PCT) steps.push({ key: "reply", values: { pct: a.answeredPct } });
  if (a?.thisMonth && a.thisMonth.n === 0) steps.push({ key: "askReviews" });

  if (!d.posts) steps.push({ key: "postsStart", values: { n: POSTS_MES } });
  else if (d.posts.thisMonth < POSTS_MES) steps.push({ key: "posts", values: { n: POSTS_MES, done: d.posts.thisMonth } });

  if (d.aiOverview && d.aiOverview.cited === 0) steps.push({ key: "ai" });

  return steps.length ? steps.slice(0, STEPS_MAX) : [{ key: "keep" }];
}

export function readData(json: string): ReportData | null {
  try {
    const d = JSON.parse(json) as ReportData;
    return d && d.version === 1 && isPeriod(d.period) && typeof d.client?.name === "string" ? d : null;
  } catch {
    return null;
  }
}

export type Translate = (key: string, values?: Record<string, string | number>) => string;

export type Section = {
  id: "saude" | "grade" | "rankTracking" | "insights" | "avaliacoes" | "postagens" | "visaoIa" | "aiVisibility" | "nextSteps" | "plano";
  titulo: string;
  destaque: string | null;
  linhas: string[];
  semNumero?: true;
  brief?: string[];
};

function rankSection(tracking: RankTracking, t: Translate, language: ReportLanguage, num: (n: number, houses?: number) => string): Section {
  const lines: string[] = [];
  const brief: string[] = [];
  const lowerIsBetter = (now: number | null, before: number | null) => {
    if (now === null || before === null) return "—";
    const change = -Math.round((now - before) * 10) / 10 || 0;
    if (change === 0) return t("rankSame");
    return change > 0 ? t("rankBetter", { n: num(change, 1) }) : t("rankWorse", { n: num(-change, 1) });
  };
  const solvChange = (now: number, before: number) => (now > before ? t("rankSolvUp", { n: now - before }) : now < before ? t("rankSolvDown", { n: before - now }) : t("rankSolvSame"));
  for (const k of tracking.keywords) {
    const r = k.latest;
    if (!r) {
      lines.push(t("rankNoRun", { keyword: k.keyword }));
      continue;
    }
    const word = t("rankWord", { keyword: k.keyword, arp: r.arp === null ? "—" : num(r.arp, 1), atrp: num(r.atrp, 1), solv: r.solv });
    lines.push(word);
    brief.push(word);
    const p = k.previous;
    lines.push(p ? t("rankVs", { date: shortDate(p.readAt, language), arp: lowerIsBetter(r.arp, p.arp), atrp: lowerIsBetter(r.atrp, p.atrp), solv: solvChange(r.solv, p.solv) }) : t("rankNoPrevious"));
    lines.push(r.best === null ? t("rankPinsNone", { total: r.total, depth: r.depth }) : t("rankPins", { best: r.best, worst: r.worst ?? r.best, missing: r.missing, total: r.total, depth: r.depth }));
  }
  const runs = tracking.keywords.flatMap((k) => (k.latest ? [k.latest] : []));
  const latestAt = runs.map((r) => r.readAt).sort().at(-1);
  if (latestAt) lines.push(t("rankReadOn", { date: shortDate(latestAt, language) }));
  const average = runs.length ? Math.round(runs.reduce((sum, r) => sum + r.solv, 0) / runs.length) : null;
  return { id: "rankTracking", titulo: t("rankTitle"), destaque: average === null ? null : `${num(average)}%`, linhas: lines, brief: brief.length ? brief : undefined };
}

export function monthName(period: string, language: ReportLanguage): string {
  const { inicio } = periodBounds(period);
  const text = new Intl.DateTimeFormat(language, { month: "long", year: "numeric", timeZone: "UTC" }).format(inicio);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function shortDate(iso: string, language: ReportLanguage): string {
  return formatDate(iso, language, { day: "numeric", month: "short", year: "numeric" });
}

export function shortDay(day: string, language: ReportLanguage): string {
  return formatDate(`${day}T00:00:00Z`, language, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function sections(d: ReportData, t: Translate, language: ReportLanguage): Section[] {
  const num = (n: number, houses = 0) => n.toLocaleString(language, { minimumFractionDigits: houses, maximumFractionDigits: houses });
  const output: Section[] = [];

  const s = d.health;
  if (!s) output.push({ id: "saude", titulo: t("healthTitle"), destaque: null, linhas: [t("healthNone")] });
  else {
    const rows = [t("healthRead", { date: shortDate(s.readAt, language) })];
    if (s.previous === null) rows.push(t("healthNoPrevious"));
    else if (s.score > s.previous) rows.push(t("healthUp", { n: s.score - s.previous, before: s.previous }));
    else if (s.score < s.previous) rows.push(t("healthDown", { n: s.previous - s.score, before: s.previous }));
    else rows.push(t("healthSame"));
    rows.push(s.gaps + s.partials > 0 ? t("healthGaps", { gaps: s.gaps, partials: s.partials }) : t("healthComplete"));
    output.push({ id: "saude", titulo: t("healthTitle"), destaque: t("healthScore", { rating: s.score }), linhas: rows });
  }

  if (d.grid !== undefined) {
    const g = d.grid;
    if (!g) output.push({ id: "grade", titulo: t("gridTitle"), destaque: null, linhas: [t("gridNone")] });
    else {
      const rows: string[] = [];
      for (const p of g.keywords) {
        rows.push(t("gridWord", { keyword: p.keyword, average: num(p.average, 1), top3: p.inTop3, total: p.total, pct: top3Percent(p.inTop3, p.total) }));
        if (p.level === "premium") rows.push(t("gridLevelPremium"));
        if (p.level === "ultra") rows.push(t("gridLevelUltra"));
        if (p.previous === null) rows.push(t("gridNoPrevious"));
        else if (p.average < p.previous) rows.push(t("gridUp", { n: num(p.previous - p.average, 1), before: num(p.previous, 1) }));
        else if (p.average > p.previous) rows.push(t("gridDown", { n: num(p.average - p.previous, 1), before: num(p.previous, 1) }));
        else rows.push(t("gridSame"));
      }
      rows.push(t("readOn", { date: shortDate(g.keywords[0].readAt, language) }));
      output.push({ id: "grade", titulo: t("gridTitle"), destaque: t("gridPosition", { n: num(g.keywords[0].average, 1) }), linhas: rows });
    }
  }

  if (d.rankTracking) output.push(rankSection(d.rankTracking, t, language, num));

  if (d.insights !== undefined) {
    const i = d.insights;
    if (!i) output.push({ id: "insights", titulo: t("insightsTitle"), destaque: null, linhas: [t("insightsNone")] });
    else {
      const rows = [
        t("insightsViews", { search: num(i.search), maps: num(i.maps) }),
        t("insightsActions", { calls: i.calls, routes: i.routes, site: i.site }),
      ];
      if (i.previous) {
        const pct = (now: number, before: number) => {
          if (before <= 0) return null;
          const v = Math.round(((now - before) / before) * 100);
          return `${v > 0 ? "+" : v < 0 ? "-" : ""}${num(Math.abs(v))}%`;
        };
        const views = pct(i.views, i.previous.views);
        const actions = pct(i.actions, i.previous.actions);
        if (views) rows.push(t("insightsVsViews", { pct: views }));
        if (actions) rows.push(t("insightsVsActions", { pct: actions }));
      }
      if (i.terms.length) rows.push(t("insightsTerms", { terms: i.terms.map((x) => `“${x}”`).join(", ") }));
      rows.push(t("insightsRange", { from: shortDay(i.from, language), to: shortDay(i.to, language) }));
      output.push({ id: "insights", titulo: t("insightsTitle"), destaque: num(i.views), linhas: rows });
    }
  }

  const a = d.reviews;
  if (!a) output.push({ id: "avaliacoes", titulo: t("reviewsTitle"), destaque: null, linhas: [t("reviewsNone")] });
  else {
    const rows: string[] = [];
    if (a.total !== null) rows.push(t("reviewsTotal", { n: a.total }));
    if (a.thisMonth) rows.push(a.thisMonth.n > 0 ? t("reviewsMonth", { n: a.thisMonth.n, average: num(a.thisMonth.average, 1) }) : t("reviewsMonthNone"));
    if (a.answeredPct !== null) rows.push(t("reviewsReplied", { pct: a.answeredPct }));
    if (a.responseDays !== null) rows.push(t("reviewsReplyTime", { n: a.responseDays }));
    rows.push(a.readAt ? t("readOn", { date: shortDate(a.readAt, language) }) : t("reviewsOnlyRating"));
    output.push({ id: "avaliacoes", titulo: t("reviewsTitle"), destaque: a.rating === null ? null : num(a.rating, 1), linhas: rows });
  }

  const p = d.posts;
  if (!p) output.push({ id: "postagens", titulo: t("postsTitle"), destaque: null, linhas: [t("postsNone")] });
  else {
    const rows = [t("postsMonth", { n: p.thisMonth })];
    if (p.daysWithoutPost !== null) rows.push(t("postsLast", { n: p.daysWithoutPost }));
    if (p.averageGapDays !== null) rows.push(t("postsEvery", { n: p.averageGapDays }));
    for (const u of p.latest) rows.push(`${shortDay(u.date, language)}: ${u.text}`);
    rows.push(t("readOn", { date: shortDate(p.readAt, language) }));
    output.push({ id: "postagens", titulo: t("postsTitle"), destaque: num(p.thisMonth), linhas: rows });
  }

  if (d.aiOverview !== undefined) {
    const v = d.aiOverview;
    if (!v) output.push({ id: "visaoIa", titulo: t("aiTitle"), destaque: null, linhas: [t("aiNone")] });
    else {
      const rows = [t("aiCited", { cited: v.cited, n: v.checked, engines: v.engines.map(engineName).join(", ") })];
      if (v.citedQueries.length) rows.push(t("aiQueries", { searches: v.citedQueries.map((x) => `“${x}”`).join(", ") }));
      if (v.siteIsSource > 0) rows.push(t("aiSource", { n: v.siteIsSource }));
      if (v.previous) rows.push(t("aiPrevious", { cited: v.previous.cited, n: v.previous.checked }));
      rows.push(t("readOn", { date: shortDate(v.checkedAt, language) }));
      output.push({ id: "visaoIa", titulo: t("aiTitle"), destaque: `${num(v.cited)}/${num(v.checked)}`, linhas: rows });
    }
  }

  if (d.aiVisibility) {
    const v = d.aiVisibility;
    const rows = [t("saivLatest", { prompt: v.latest.prompt, saiv: v.latest.saiv, date: shortDate(v.latest.readAt, language) })];
    if (v.trend.length > 1) rows.push(t("saivTrend", { trend: v.trend.map((x) => `${x.saiv}%`).join(" → ") }));
    const others = v.latest.competitors.filter((c) => !c.you).slice(0, AI_TOP_NAMED);
    if (others.length) rows.push(t("saivTop", { names: others.map((c) => `${c.name} (${c.percent}%)`).join(", ") }));
    output.push({ id: "aiVisibility", titulo: t("saivTitle"), destaque: `${v.latest.saiv}%`, linhas: rows });
  }

  if (d.nextSteps?.actions.length) {
    output.push({ id: "nextSteps", titulo: t("nextStepsTitle"), destaque: null, linhas: d.nextSteps.actions.map((a) => `${a.title}: ${a.detail}`), semNumero: true });
  }

  if (d.plan !== undefined) {
    const rows = d.plan.map((p) => t(`plan.${p.key}`, p.values));
    output.push({ id: "plano", titulo: t("planTitle"), destaque: null, linhas: rows, semNumero: true });
  }
  return output;
}

const ENGINES: Record<string, string> = { google: "Google AI Overview", ai_mode: "Google AI Mode", chatgpt: "ChatGPT", gemini: "Gemini", claude: "Claude", perplexity: "Perplexity" };
const engineName = (m: string) => ENGINES[m] ?? m;

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const HEX = /^#[0-9a-f]{6}$/i;

export function buildEmail(
  d: ReportData,
  brand: { name: string; color: string },
  links: { pagina: string; pdf: string },
  t: Translate,
  language: ReportLanguage,
): { subject: string; html: string } {
  const month = monthName(d.period, language);
  const color = HEX.test(brand.color) ? brand.color : "#1A1A1A";
  const subject = t("emailSubject", { month, client: d.client.name });
  const parts = sections(d, t, language)
    .map((s) => {
      const highlight = s.destaque ? ` <strong>${escape(s.destaque)}</strong>` : "";
      const rows = (s.brief ?? s.linhas.slice(0, 3)).map((l) => `<li>${escape(l)}</li>`).join("");
      return `<div style="margin:12px 0 0;padding:16px 18px;border-radius:16px;background:#F1F3EE"><p style="margin:0 0 4px;font-size:14px;color:#092742"><b>${escape(s.titulo)}</b>${highlight}</p><ul style="margin:0;padding-left:18px;color:#33495E;font-size:14px;line-height:1.5">${rows}</ul></div>`;
    })
    .join("");
  const html = [
    `<div style="background:#FEFFFA;color:#092742;font-family:Geist,-apple-system,'Segoe UI',Arial,sans-serif">`,
    `<div style="padding:22px 24px;background:#092742;border-bottom:4px solid ${color};border-radius:16px 16px 0 0">`,
    `<p style="margin:0;color:#FEFFFA;font-weight:600;font-size:16px">${escape(brand.name)}</p></div>`,
    `<div style="padding:24px">`,
    `<p style="margin:0 0 4px;color:#33495E;font-size:13px">${escape(t("title"))} · ${escape(month)}</p>`,
    `<h1 style="font-size:24px;letter-spacing:-0.02em;margin:0 0 10px">${escape(d.client.name)}</h1>`,
    `<p style="margin:0 0 8px;color:#33495E">${escape(t("emailIntro", { month, client: d.client.name }))}</p>`,
    parts,
    `<p style="margin:28px 0 10px"><a href="${escape(links.pagina)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:${color};color:${textColor(color)};text-decoration:none;font-weight:600">${escape(t("emailOpen"))}</a></p>`,
    `<p style="margin:0"><a href="${escape(links.pdf)}" style="color:#092742">${escape(t("downloadPdf"))}</a></p>`,
    `</div></div>`,
  ].join("");
  return { subject, html };
}
