import { gridMetrics } from "@/features/grid/metrics";
import { top3Percent } from "@/features/grid/model";

import type { Translate } from "../copy";
import type { ReportArea, ReportData, ReportPin } from "../report-data";
import { monthWord, nextPeriod, shortDate, shortDay, shortMonth, type ReportLanguage } from "../monthly/report-period";

const STEPS_SHOWN = 4;
const RIVALS_NAMED = 3;
const INTERNAL_STEPS: ReadonlySet<string> = new Set(["readHealth"]);
const ENGINES: Record<string, string> = { google: "Google AI Overview", ai_mode: "Google AI Mode", chatgpt: "ChatGPT", gemini: "Gemini", claude: "Claude", perplexity: "Perplexity" };

export type Direction = "up" | "down" | "same";
export type Change = { direction: Direction; text: string };
export type FigureId = "contacts" | "views" | "rating" | "health";
export type Figure = { id: FigureId; label: string; value: string; change: Change | null; note: string };
export type SearchPlace = { keyword: string; percent: number; before: number | null; change: Change; readAt: string };
export type SearchMap = SearchPlace & { size: number; area: ReportArea; beforePins: ReportPin[] | null; beforeAt: string | null };
export type MonthBar = { label: string; value: number; text: string; current: boolean };
export type Step = { title: string; detail: string | null };
export type DetailGroup = { title: string; lines: string[] };

export type ReportStory = {
  month: string;
  headline: string;
  headlineNote: string | null;
  headlineDirection: Direction;
  figures: Figure[];
  maps: SearchMap[];
  searches: SearchPlace[];
  contacts: { months: MonthBar[]; parts: Array<{ id: "calls" | "directions" | "website" | "other"; label: string; value: number; text: string }> } | null;
  done: string[];
  next: Step[];
  nextMonth: string;
  details: DetailGroup[];
};

const directionOf = (change: number): Direction => (change > 0 ? "up" : change < 0 ? "down" : "same");
const keyOf = (keyword: string) => keyword.trim().toLocaleLowerCase();

function percentChange(now: number, before: number | undefined): number | null {
  return before ? Math.round(((now - before) / before) * 100) : null;
}

function searchPlaces(d: ReportData, t: Translate): Array<SearchPlace & { map: Omit<SearchMap, keyof SearchPlace> | null }> {
  const place = (keyword: string, percent: number, before: number | null, readAt: string) => {
    const change = before === null ? 0 : percent - before;
    const text = before === null ? t("story.firstReading") : change === 0 ? t("story.samePlace") : t("story.placeBefore", { n: before });
    return { keyword, percent, before, readAt, change: { direction: directionOf(change), text } };
  };
  const scanned = (d.grid?.keywords ?? []).map((k) => ({
    ...place(k.keyword, top3Percent(k.inTop3, k.total), k.before ? top3Percent(k.before.inTop3, k.before.total) : null, k.readAt),
    ...(k.before || k.previous === null ? {} : { change: { direction: directionOf(k.previous - k.average), text: t("story.averageBefore", { now: k.average, n: k.previous }) } }),
    map: k.area ? { size: k.size, area: k.area, beforePins: k.before?.pins ?? null, beforeAt: k.before?.readAt ?? null } : null,
  }));
  const seen = new Set(scanned.map((s) => keyOf(s.keyword)));
  const tracked = (d.rankTracking?.keywords ?? []).flatMap((k) => (k.latest && !seen.has(keyOf(k.keyword)) ? [{ ...place(k.keyword, k.latest.solv, k.previous?.solv ?? null, k.latest.readAt), map: null }] : []));
  return [...scanned, ...tracked].sort((a, b) => b.percent - a.percent);
}

function nextSteps(d: ReportData, t: Translate): Step[] {
  const written = d.nextSteps?.actions ?? [];
  if (written.length) return written.slice(0, STEPS_SHOWN).map(({ title, detail }) => ({ title, detail: detail || null }));
  return (d.plan ?? [])
    .filter((step) => !INTERNAL_STEPS.has(step.key))
    .slice(0, STEPS_SHOWN)
    .map((step) => ({ title: t(`plan.${step.key}`, step.values), detail: null }));
}

function detailGroups(d: ReportData, t: Translate, language: ReportLanguage): DetailGroup[] {
  const quoted = (items: readonly string[]) => items.map((item) => `“${item}”`).join(", ");
  const groups: DetailGroup[] = [];
  if (d.insights) {
    const n = (value: number) => value.toLocaleString(language);
    const lines = [t("insightsViews", { search: n(d.insights.search), maps: n(d.insights.maps) })];
    if (d.insights.terms.length) lines.push(t("insightsTerms", { terms: quoted(d.insights.terms) }));
    lines.push(t("insightsRange", { from: shortDay(d.insights.from, language), to: shortDay(d.insights.to, language) }));
    groups.push({ title: t("insightsTitle"), lines });
  }
  const ai: string[] = [];
  if (d.aiOverview) {
    const v = d.aiOverview;
    ai.push(t("aiCited", { cited: v.cited, n: v.checked, engines: v.engines.map((engine) => ENGINES[engine] ?? engine).join(", ") }));
    if (v.previous) ai.push(t("aiPrevious", { cited: v.previous.cited, n: v.previous.checked }));
    if (v.citedQueries.length) ai.push(t("aiQueries", { searches: quoted(v.citedQueries) }));
    if (v.siteIsSource > 0) ai.push(t("aiSource", { n: v.siteIsSource }));
  }
  if (d.aiVisibility) {
    const { latest, trend } = d.aiVisibility;
    ai.push(t("saivLatest", { prompt: latest.prompt, saiv: latest.saiv, date: shortDate(latest.readAt, language) }));
    if (trend.length > 1) ai.push(t("saivTrend", { trend: trend.map((point) => `${point.saiv}%`).join(", ") }));
    const rivals = latest.competitors.filter((rival) => !rival.you).slice(0, RIVALS_NAMED);
    if (rivals.length) ai.push(t("saivTop", { names: rivals.map((rival) => `${rival.name} (${rival.percent}%)`).join(", ") }));
  }
  if (ai.length) groups.push({ title: t("aiTitle"), lines: ai });
  if (d.posts?.latest.length) groups.push({ title: t("postsTitle"), lines: d.posts.latest.map((post) => `${shortDay(post.date, language)}: ${post.text}`) });
  return groups;
}

export function areaSummary(pins: readonly ReportPin[]): { percent: number; first: number; second: number; third: number; outside: number } {
  const ranks = pins.map(([, , rank]) => rank);
  const between = (low: number, high: number) => ranks.filter((rank) => rank !== null && rank >= low && rank <= high).length;
  const first = between(1, 3);
  const second = between(4, 10);
  const third = between(11, 20);
  return { percent: gridMetrics(ranks.map((rank) => ({ rank })), 20).solv, first, second, third, outside: ranks.length - first - second - third };
}

export function reportStory(d: ReportData, t: Translate, language: ReportLanguage, options: { hideNext: boolean } = { hideNext: false }): ReportStory {
  const n = (value: number, places = 0) => value.toLocaleString(language, { minimumFractionDigits: places, maximumFractionDigits: places });
  const month = monthWord(d.period, language);
  const i = d.insights ?? null;
  const contactChange = i ? percentChange(i.actions, i.previous?.actions) : null;
  const viewChange = i ? percentChange(i.views, i.previous?.views) : null;
  const versusLastMonth = (change: number | null): Change | null => (change === null ? null : { direction: directionOf(change), text: change === 0 ? t("story.sameMonth") : t("story.monthChange", { n: n(Math.abs(change)) }) });

  const places = searchPlaces(d, t);
  const searches = places.map(({ map, ...search }) => {
    void map;
    return search;
  });
  const maps = places.flatMap(({ map, ...search }) => (map ? [{ ...search, ...map }] : []));

  const figures: Figure[] = [];
  if (i) {
    figures.push({ id: "contacts", label: t("story.contacts"), value: n(i.actions), change: versusLastMonth(contactChange), note: t("story.contactsNote") });
    figures.push({ id: "views", label: t("ui.kpiViews"), value: n(i.views), change: versusLastMonth(viewChange), note: t("ui.kpiViewsNote") });
  }
  if (d.reviews?.rating != null) figures.push({ id: "rating", label: t("ui.kpiRating"), value: n(d.reviews.rating, 1), change: null, note: d.reviews.total === null ? "" : t("ui.kpiRatingNote", { n: d.reviews.total }) });
  if (d.health) {
    const { score, previous } = d.health;
    const change: Change | null = previous === null ? null : { direction: directionOf(score - previous), text: score === previous ? t("story.sameScore") : t("story.scoreBefore", { n: previous }) };
    figures.push({ id: "health", label: t("ui.kpiHealth"), value: n(score), change, note: t("ui.kpiHealthNote") });
  }

  const known = i ? i.calls + i.routes + i.site : 0;
  const parts = i
    ? (
        [
          ["calls", i.calls],
          ["directions", i.routes],
          ["website", i.site],
          ["other", Math.max(0, i.actions - known)],
        ] as const
      )
        .filter(([, value]) => value > 0)
        .map(([id, value]) => ({ id, label: t(`ui.${id}`), value, text: n(value) }))
    : [];
  const months = (i?.months ?? []).map((entry) => ({ label: shortMonth(entry.month, language), value: entry.contacts, text: n(entry.contacts), current: entry.month === d.period }));

  const done: string[] = [];
  if (d.posts && d.posts.thisMonth > 0) done.push(t("story.donePosts", { n: d.posts.thisMonth }));
  if (d.reviews?.thisMonth && d.reviews.thisMonth.n > 0) done.push(t("story.doneReviews", { n: d.reviews.thisMonth.n, average: n(d.reviews.thisMonth.average, 1) }));
  if (d.reviews?.answeredPct) done.push(t("story.doneReplies", { pct: d.reviews.answeredPct }));
  if (d.health && d.health.previous !== null && d.health.score > d.health.previous) done.push(t("story.doneHealth", { from: d.health.previous, to: d.health.score }));
  const risen = searches.filter((search) => search.change.direction === "up").length;
  if (risen > 0) done.push(t("story.doneSearches", { n: risen, total: searches.length }));

  const client = d.client.name;
  const best = searches[0];
  const headline = i
    ? t(d.partial ? "story.leadContactsSoFar" : "story.leadContacts", { n: i.actions, client, month })
    : best && best.percent > 0
      ? t("story.leadPlace", { pct: best.percent, keyword: best.keyword, client })
      : d.reviews?.rating != null
        ? t("story.leadRating", { rating: n(d.reviews.rating, 1), client })
        : t("story.leadPlain", { client, month });
  const headlineNote = !i || contactChange === null ? null : contactChange === 0 ? t("story.leadSame") : t(contactChange > 0 ? "story.leadMore" : "story.leadFewer", { n: n(Math.abs(contactChange)) });

  return {
    month,
    headline,
    headlineNote,
    headlineDirection: directionOf(contactChange ?? 0),
    figures,
    maps,
    searches,
    contacts: i && i.actions > 0 ? { months, parts } : null,
    done,
    next: options.hideNext ? [] : nextSteps(d, t),
    nextMonth: monthWord(nextPeriod(d.period), language),
    details: detailGroups(d, t, language),
  };
}

export const REPORT_PARTS = ["insights", "grid", "reviews", "health", "posts", "ai"] as const;
export type ReportPart = (typeof REPORT_PARTS)[number];

export function missingParts(d: ReportData): ReportPart[] {
  const missing: Record<ReportPart, boolean> = {
    insights: !d.insights,
    grid: !d.grid && !d.rankTracking?.keywords.some((k) => k.latest),
    reviews: !d.reviews?.thisMonth,
    health: !d.health,
    posts: !d.posts,
    ai: !d.aiOverview && !d.aiVisibility,
  };
  return REPORT_PARTS.filter((part) => missing[part]);
}
