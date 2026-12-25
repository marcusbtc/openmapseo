import { isoDay, totals, type Serie, type Term } from "@/platform/google-business/performance-api";
import { DEFAULT_LEVEL, storedLevel } from "@/features/grid/model";
import { gridMetrics, roundMetric } from "@/features/grid/metrics";

import type {
  AiCheckInput,
  AiGridReportInput,
  AiVisibilityReport,
  CampaignRunInput,
  ContactMonth,
  GridReadingInput,
  HealthItemInput,
  PlanStep,
  RankKeyword,
  RankRun,
  RankTracking,
  ReportData,
  ReportInput,
} from "../report-data";
import { periodBounds } from "./report-period";

const AI_TREND_RUNS = 6;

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

const POST_TEXT = 280;
const POSTS_IN_REPORT = 3;
const day = 86_400_000;

function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

export function buildData(e: ReportInput): ReportData {
  const { start, end } = periodBounds(e.period);
  const until = e.now.getTime() < end.getTime() ? e.now : end;

  const sorted = [...e.readings].sort((a, b) => a.readAt.getTime() - b.readAt.getTime());
  const untilEnd = sorted.filter((l) => l.readAt.getTime() < until.getTime());
  const before = sorted.filter((l) => l.readAt.getTime() < start.getTime());
  const latest = untilEnd.at(-1);
  const health: ReportData["health"] = latest
    ? {
        score: latest.score,
        previous: latest.readAt.getTime() >= start.getTime() ? (before.at(-1)?.score ?? null) : null,
        gaps: latest.missing,
        partials: latest.partial,
        readingsInMonth: untilEnd.filter((l) => l.readAt.getTime() >= start.getTime()).length,
        readAt: latest.readAt.toISOString(),
      }
    : null;

  let reviews: ReportData["reviews"] = null;
  const a = e.reviews;
  if (a) {
    const r = a.result;
    const covers = a.createdAt.getTime() >= start.getTime();
    const postsInMonth = covers ? r.porMes.find((m) => m.mes === e.period) : undefined;
    reviews = {
      rating: r.nota,
      total: r.total,
      thisMonth: covers ? (postsInMonth ? { n: postsInMonth.n, average: postsInMonth.media } : { n: 0, average: 0 }) : null,
      answeredPct: r.coletadas > 0 ? Math.round((r.respondidas / r.coletadas) * 100) : null,
      responseDays: r.tempoRespostaDias,
      readAt: a.createdAt.toISOString(),
    };
  } else if (e.profile.ratingHundredths !== null || e.profile.reviewCount !== null) {
    reviews = {
      rating: e.profile.ratingHundredths === null ? null : Math.round(e.profile.ratingHundredths / 10) / 10,
      total: e.profile.reviewCount,
      thisMonth: null,
      answeredPct: null,
      responseDays: null,
      readAt: null,
    };
  }

  let posts: ReportData["posts"] = null;
  const p = e.posts;
  if (p && p.createdAt.getTime() >= start.getTime()) {
    const r = p.result;
    const inPeriod = (data: string | null) => data !== null && data.slice(0, 7) === e.period;
    const latestDate = r.ultimas.map((u) => u.data).find((d): d is string => d !== null);
    posts = {
      thisMonth: r.porMes.find((m) => m.mes === e.period)?.n ?? 0,
      daysWithoutPost: latestDate ? Math.max(0, Math.floor((until.getTime() - Date.parse(`${latestDate}T00:00:00Z`)) / day)) : null,
      averageGapDays: r.intervaloMedioDias,
      latest: r.ultimas
        .filter((u) => inPeriod(u.data) && u.texto.trim())
        .slice(0, POSTS_IN_REPORT)
        .map((u) => ({ date: u.data as string, text: truncate(u.texto, POST_TEXT) })),
      readAt: p.createdAt.toISOString(),
    };
  }

  const grid = gradeDoMes(e.grids ?? [], start, until);
  const aiOverview = monthAiOverview(e.aiChecks ?? [], start, until);
  const insights = e.insights ?? null;
  const aiVisibility = e.aiGrids ? aiVisibilityOf(e.aiGrids, until) : null;

  return {
    version: 1,
    period: e.period,
    generatedAt: e.now.toISOString(),
    partial: e.now.getTime() < end.getTime(),
    client: {
      name: e.profile.name,
      city: e.profile.city?.trim() || null,
      category: e.profile.category?.trim() || null,
      site: e.profile.site?.trim() || null,
    },
    health: health,
    reviews: reviews,
    posts: posts,
    grid: grid,
    insights,
    aiOverview: aiOverview,
    plan: buildPlan({ health: health, reviews: reviews, posts: posts, grid: grid, aiOverview: aiOverview }, health ? (e.healthItems ?? []) : []),
    ...(e.campaigns ? { rankTracking: rankTrackingOf(e.campaigns.runs, e.campaigns.keywords, until) } : {}),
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

const GRIDS_IN_REPORT = 6;
const oneHouse = (n: number) => Math.round(n * 10) / 10;

const centerOf = ({ area }: GridReadingInput) => (area?.center ? `${area.center.latitude},${area.center.longitude}` : "");

export function gradeDoMes(grids: readonly GridReadingInput[], start: Date, until: Date): ReportData["grid"] {
  const sorted = [...grids].sort((a, b) => b.readAt.getTime() - a.readAt.getTime());
  const key = (p: string) => p.trim().toLowerCase();
  const inMonth = sorted.filter((g) => g.readAt.getTime() >= start.getTime() && g.readAt.getTime() < until.getTime());
  const views = new Set<string>();
  const keywords: NonNullable<ReportData["grid"]>["keywords"] = [];
  for (const g of inMonth) {
    const k = key(g.keyword);
    if (views.has(k)) continue;
    views.add(k);
    const before = sorted.find((x) => key(x.keyword) === k && x.size === g.size && x.shape === g.shape && centerOf(x) === centerOf(g) && x.readAt.getTime() < start.getTime());
    keywords.push({
      keyword: g.keyword.trim(),
      size: g.size,
      ...(storedLevel(g.level) === DEFAULT_LEVEL ? {} : { level: storedLevel(g.level) }),
      average: oneHouse(g.nearAverage),
      inTop3: g.inTop3,
      total: g.total,
      previous: before ? oneHouse(before.nearAverage) : null,
      readAt: g.readAt.toISOString(),
      ...(g.area ? { area: g.area } : {}),
      ...(before?.area ? { before: { inTop3: before.inTop3, total: before.total, readAt: before.readAt.toISOString(), pins: before.area.pins } } : {}),
    });
    if (keywords.length === GRIDS_IN_REPORT) break;
  }
  return keywords.length ? { keywords: keywords } : null;
}

const CITED_SEARCHES = 3;

export function monthAiOverview(rows: readonly AiCheckInput[], start: Date, until: Date): ReportData["aiOverview"] {
  const sorted = [...rows].sort((a, b) => b.doneAt.getTime() - a.doneAt.getTime());
  const latest = sorted.find((l) => l.doneAt.getTime() >= start.getTime() && l.doneAt.getTime() < until.getTime());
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

export function monthWindows(period: string, now: Date): { from: string; until: string; fromPrevious: string; untilPrevious: string } | null {
  const { start, end } = periodBounds(period);
  const closed = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) - GOOGLE_DELAY_DAYS * DAY_MS);
  const lastDay = new Date(Math.min(end.getTime() - DAY_MS, closed.getTime()));
  if (lastDay.getTime() < start.getTime()) return null;
  const days = Math.round((lastDay.getTime() - start.getTime()) / DAY_MS) + 1;
  const previousStart = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - 1, 1));
  const previousEnd = new Date(Math.min(start.getTime() - DAY_MS, previousStart.getTime() + (days - 1) * DAY_MS));
  return { from: isoDay(start), until: isoDay(lastDay), fromPrevious: isoDay(previousStart), untilPrevious: isoDay(previousEnd) };
}

const TERMS_IN_REPORT = 5;
const MONTHS_IN_REPORT = 6;

function monthsAgo(period: string, months: number): string {
  const { start } = periodBounds(period);
  return isoDay(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() - months, 1)));
}

export const firstMonthDay = (period: string) => monthsAgo(period, MONTHS_IN_REPORT - 1);

function contactMonths(series: Serie, period: string, until: string): ContactMonth[] {
  const months = Array.from({ length: MONTHS_IN_REPORT }, (_, index) => monthsAgo(period, MONTHS_IN_REPORT - 1 - index)).map((from) => {
    const month = from.slice(0, 7);
    const lastDay = isoDay(new Date(periodBounds(month).end.getTime() - DAY_MS));
    return { month, contacts: totals(series, from, lastDay < until ? lastDay : until).acoes };
  });
  const started = months.findIndex((entry) => entry.contacts > 0);
  return started < 0 ? [] : months.slice(started);
}

export function summarizeMonthInsights(series: Serie, terms: readonly Term[], j: NonNullable<ReturnType<typeof monthWindows>>): NonNullable<ReportData["insights"]> {
  const current = totals(series, j.from, j.until);
  const previous = totals(series, j.fromPrevious, j.untilPrevious);
  const months = contactMonths(series, j.from.slice(0, 7), j.until);
  return {
    from: j.from,
    to: j.until,
    views: current.vistas,
    search: current.busca,
    maps: current.maps,
    calls: current.ligacoes,
    routes: current.rotas,
    site: current.site,
    actions: current.acoes,
    previous: previous.vistas > 0 || previous.acoes > 0 ? { views: previous.vistas, actions: previous.acoes } : null,
    terms: terms.slice(0, TERMS_IN_REPORT).map((t) => truncate(t.termo, 80)),
    ...(months.length > 1 ? { months } : {}),
  };
}

const STEPS_MAX = 5;
const HEALTH_ITEMS_IN_PLAN = 2;
const RESPONSE_MIN_PCT = 90;
const POSTS_OF_MONTH = 4;
const TARGET_GRID = 3;

export function buildPlan(
  d: Pick<ReportData, "health" | "reviews" | "posts" | "grid" | "aiOverview">,
  healthItems: readonly HealthItemInput[],
): PlanStep[] {
  const steps: PlanStep[] = [];
  if (!d.health) steps.push({ key: "readHealth" });
  else {
    const worstItems = healthItems
      .filter((i) => i.state !== "ok" && i.pointsLost > 0)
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

  if (!d.posts) steps.push({ key: "postsStart", values: { n: POSTS_OF_MONTH } });
  else if (d.posts.thisMonth < POSTS_OF_MONTH) steps.push({ key: "posts", values: { n: POSTS_OF_MONTH, done: d.posts.thisMonth } });

  if (d.aiOverview && d.aiOverview.cited === 0) steps.push({ key: "ai" });

  return steps.length ? steps.slice(0, STEPS_MAX) : [{ key: "keep" }];
}
