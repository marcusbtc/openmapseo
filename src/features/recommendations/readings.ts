import "server-only";

import { readReadingJson } from "@/features/competitors/model";
import { knownOwnRating } from "@/features/gbp/own-rating-store";
import { gridMetrics } from "@/features/grid/metrics";
import { LEVEL_DEPTH, storedLevel } from "@/features/grid/model";
import { storedRanks } from "@/features/grid/store";
import { auditProfile } from "@/features/health/health";
import { readLatestReading } from "@/features/health/store";
import { dirPosts } from "@/features/posts/archive";
import { readPublications } from "@/features/posts/published";
import { db } from "@/platform/db/db";

import type { ProfileReadings } from "./model";

const DAY = 86_400_000;
const GRID_KEYWORDS = 6;
const GRID_WINDOW_DAYS = 180;
const INSIGHTS_DAYS = 28;
const REVIEWS_SAMPLE = 100;

const round1 = (n: number) => Math.round(n * 10) / 10;

async function latestGrids(accountId: string, profileId: string, now: Date): Promise<ProfileReadings["grids"]> {
  const rows = await db.gridReading.findMany({
    where: { accountId, profileId, source: "real", readAt: { gte: new Date(now.getTime() - GRID_WINDOW_DAYS * DAY) } },
    orderBy: { readAt: "desc" },
    take: 60,
    select: { keyword: true, pointsJson: true, level: true, readAt: true },
  });
  const seen = new Set<string>();
  const out: ProfileReadings["grids"] = [];
  for (const row of rows) {
    const key = row.keyword.trim().toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const ranks = storedRanks(row.pointsJson);
    if (!ranks.length) continue;
    const m = gridMetrics(ranks, LEVEL_DEPTH[storedLevel(row.level)]);
    out.push({ keyword: row.keyword, arp: m.arp === null ? null : round1(m.arp), atrp: round1(m.atrp), solv: m.solv, readAt: row.readAt.toISOString() });
    if (out.length === GRID_KEYWORDS) break;
  }
  return out;
}

async function reviewsOf(accountId: string, profile: { id: string; googleLocation: string | null; ratingHundredths: number | null; reviewCount: number | null; updatedAt: Date }, now: Date): Promise<ProfileReadings["reviews"]> {
  const known = await knownOwnRating(accountId, profile);
  const location = profile.googleLocation;
  const rows = location
    ? await db.profileReview.findMany({ where: { accountId, location }, orderBy: { reviewedAt: "desc" }, take: REVIEWS_SAMPLE, select: { reviewedAt: true, googleReply: true, state: true } })
    : [];
  if (known.rating === null && known.reviewCount === null && !rows.length) return null;
  const answered = rows.filter((r) => r.googleReply || r.state === "published").length;
  return {
    rating: known.rating,
    count: known.reviewCount,
    last30Days: rows.length ? rows.filter((r) => r.reviewedAt.getTime() >= now.getTime() - 30 * DAY).length : null,
    answeredPct: rows.length ? Math.round((answered / rows.length) * 100) : null,
    latestAt: rows[0]?.reviewedAt.toISOString() ?? null,
  };
}

async function postsOf(accountId: string, now: Date): Promise<ProfileReadings["posts"]> {
  const [scheduled, published] = await Promise.all([
    db.scheduledPost.findMany({ where: { accountId, publishedAt: { not: null } }, select: { postId: true, publishedAt: true } }),
    readPublications(dirPosts(), accountId).catch(() => ({})),
  ]);
  const dates = new Map<string, number>();
  for (const row of scheduled) if (row.publishedAt) dates.set(row.postId, row.publishedAt.getTime());
  for (const [postId, p] of Object.entries(published)) {
    const at = Date.parse(p.at);
    if (Number.isFinite(at)) dates.set(postId, at);
  }
  if (!dates.size) return null;
  const times = [...dates.values()];
  return { last30Days: times.filter((t) => t >= now.getTime() - 30 * DAY).length, lastAt: new Date(Math.max(...times)).toISOString() };
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

async function insightsOf(accountId: string, location: string | null): Promise<ProfileReadings["insights"]> {
  if (!location) return null;
  const latest = await db.insightsDay.findFirst({ where: { accountId, location }, orderBy: { day: "desc" }, select: { day: true } });
  if (!latest) return null;
  const end = new Date(`${latest.day}T00:00:00Z`);
  const start = new Date(end.getTime() - (2 * INSIGHTS_DAYS - 1) * DAY);
  const middle = dayKey(new Date(end.getTime() - (INSIGHTS_DAYS - 1) * DAY));
  const days = await db.insightsDay.findMany({ where: { accountId, location, day: { gte: dayKey(start), lte: latest.day } } });
  const sum = (recent: boolean, pick: (d: (typeof days)[number]) => number) => days.filter((d) => (d.day >= middle) === recent).reduce((total, d) => total + pick(d), 0);
  const views = (d: (typeof days)[number]) => d.searchMobile + d.searchDesktop + d.mapsMobile + d.mapsDesktop;
  const acts = (d: (typeof days)[number]) => d.calls + d.directions + d.website;
  return { views: sum(true, views), previousViews: sum(false, views), actions: sum(true, acts), previousActions: sum(false, acts), to: latest.day };
}

async function competitorsOf(accountId: string, profileId: string): Promise<ProfileReadings["competitors"]> {
  const rows = await db.competitorReading.findMany({ where: { accountId, profileId }, orderBy: { readAt: "desc" }, take: 3, select: { dataJson: true } });
  for (const row of rows) {
    const reading = readReadingJson(row.dataJson);
    if (!reading) continue;
    return {
      term: reading.term,
      yourRank: reading.you.rank,
      top: reading.competitors.slice(0, 3).map((c) => ({ name: c.name, rank: c.rank, rating: c.rating, reviewCount: c.reviewCount })),
    };
  }
  return null;
}

export async function readProfileReadings(accountId: string, profileId: string, now: Date = new Date()): Promise<ProfileReadings | null> {
  const profile = await db.googleProfile.findFirst({
    where: { id: profileId, accountId, active: true },
    select: { id: true, name: true, category: true, city: true, googleLocation: true, ratingHundredths: true, reviewCount: true, updatedAt: true },
  });
  if (!profile) return null;
  const [latest, grids, reviews, posts, insights, competitors] = await Promise.all([
    readLatestReading(accountId, profile.id),
    latestGrids(accountId, profile.id, now),
    reviewsOf(accountId, profile, now),
    postsOf(accountId, now),
    insightsOf(accountId, profile.googleLocation),
    competitorsOf(accountId, profile.id),
  ]);
  const audit = latest ? auditProfile(latest.profile) : null;
  return {
    profile: { name: profile.name, category: profile.category, city: profile.city },
    health:
      latest && audit
        ? {
            score: audit.nota,
            readAt: latest.readAt.toISOString(),
            gaps: audit.items.filter((i) => i.estado !== "ok").map((i) => ({ item: i.id, state: i.estado, pointsLost: i.pointsLost })),
            photos: latest.profile.photoCount,
          }
        : null,
    grids,
    reviews,
    posts,
    insights,
    competitors,
  };
}
