import { top3Percent } from "@/features/grid/model";

import type { RankTracking, ReportData } from "./report-data";
import { shortDate, shortDay, type ReportLanguage } from "./report-period";

const AI_TOP_NAMED = 3;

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
