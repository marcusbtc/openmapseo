import "server-only";

import { readOffers } from "@/features/offers/store";
import { liveDeps as protectionDeps } from "@/features/profile-protection/deps";
import { measureSpeed } from "@/features/site-audit/speed";
import type { Lookup } from "@/features/webhooks/address";
import { systemLookup } from "@/features/webhooks/transport";
import { db } from "@/platform/db/db";
import { hourLines } from "@/platform/google-business/location-fields";
import { limitExceeded } from "@/platform/rate-limit";

import { analyzeCrawl, diffCrawls, ISSUE_CODES, type CrawlDiff, type CrawlProfile, type CrawlSummary, type Issue } from "./checks";
import { clampPages, crawlSite, type CrawledPage, type Fetcher } from "./crawl";
import { guardedFetcher, guardedUrl, readRobots } from "./fetcher";
import { parseRobots } from "./robots";

export const CRAWLS_PER_DAY = 10;
const START_GAP_MS = 60_000;
const STALE_MS = 20 * 60_000;
const HISTORY = 12;

export type CrawlStart = { ok: true; id: string; maxPages: number } | { ok: false; code: "no_profile" | "no_site" | "site_address" | "running" | "daily_limit" | "wait" };

export type PageRow = { url: string; status: number; title: string | null; description: string | null; h1: string | null; ms: number };

export type CrawlView = {
  id: string;
  profileId: string;
  site: string;
  status: "running" | "done" | "failed";
  error: string | null;
  maxPages: number;
  pages: number;
  score: number | null;
  issueCount: number;
  createdAt: Date;
  finishedAt: Date | null;
};

export type CrawlDetail = CrawlView & { summary: CrawlSummary | null; pageRows: PageRow[]; diff: CrawlDiff | null; previousId: string | null };

export type CrawlDeps = { fetcher?: (start: string) => Fetcher; lookup?: Lookup; speed?: (url: string) => ReturnType<typeof measureSpeed>; profileExtras?: (accountId: string, profileId: string) => Promise<Pick<CrawlProfile, "hours" | "services" | "cities">> };

type Row = Awaited<ReturnType<typeof db.siteCrawl.findFirstOrThrow>>;

function statusOf(row: Pick<Row, "status" | "createdAt">, now = Date.now()): CrawlView["status"] {
  if (row.status === "running" && now - row.createdAt.getTime() > STALE_MS) return "failed";
  return row.status === "done" || row.status === "failed" ? row.status : "running";
}

function view(row: Row): CrawlView {
  const status = statusOf(row);
  return {
    id: row.id,
    profileId: row.profileId,
    site: row.site,
    status,
    error: status === "failed" ? (row.error ?? "interrupted") : null,
    maxPages: row.maxPages,
    pages: row.pages,
    score: row.score,
    issueCount: row.issueCount,
    createdAt: row.createdAt,
    finishedAt: row.finishedAt,
  };
}

function readSummary(json: string | null): CrawlSummary | null {
  if (!json) return null;
  try {
    const raw = JSON.parse(json) as CrawlSummary;
    if (!raw || !Array.isArray(raw.issues)) return null;
    return { ...raw, issues: raw.issues.filter((i: Issue) => (ISSUE_CODES as readonly string[]).includes(i.code)) };
  } catch {
    return null;
  }
}

function readPages(json: string | null): PageRow[] {
  if (!json) return [];
  try {
    const rows = JSON.parse(json) as PageRow[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

async function profileOf(accountId: string, profileId?: string) {
  return db.googleProfile.findFirst({
    where: { accountId, active: true, ...(profileId ? { id: profileId } : {}) },
    orderBy: [{ favorite: "desc" }, { updatedAt: "desc" }],
    select: { id: true, name: true, phone: true, address: true, city: true, site: true, latitude: true, longitude: true, googleLocation: true },
  });
}

async function liveExtras(accountId: string, profileId: string): Promise<Pick<CrawlProfile, "hours" | "services" | "cities">> {
  const [profile, offers, connection] = await Promise.all([
    db.googleProfile.findFirst({ where: { id: profileId, accountId }, select: { city: true, googleLocation: true } }),
    readOffers(accountId, profileId).catch(() => null),
    db.connectedAccount.findUnique({ where: { accountId_network: { accountId, network: "GOOGLE_BUSINESS" } }, select: { validatedAt: true } }),
  ]);
  const services = offers?.ok ? offers.offers.services.map((s) => s.name) : [];
  const cities = profile?.city ? [profile.city] : [];
  let hours: string[] | null = null;
  if (profile?.googleLocation && connection?.validatedAt) {
    try {
      const live = await protectionDeps().google(accountId, profile.googleLocation, (c) => c.read());
      hours = hourLines(live.values.hours).map((h) => `${h.day} ${h.opens}-${h.closes}`);
      for (const place of live.serviceArea?.places ?? []) {
        const city = place.placeName.split(",")[0]?.trim();
        if (city && !cities.some((c) => c.toLowerCase() === city.toLowerCase())) cities.push(city);
      }
    } catch {
      hours = null;
    }
  }
  return { hours, services, cities: cities.slice(0, 20) };
}

export async function startCrawl(accountId: string, rawPages: unknown, profileId?: string, deps: CrawlDeps = {}): Promise<CrawlStart> {
  const profile = await profileOf(accountId, profileId);
  if (!profile) return { ok: false, code: "no_profile" };
  if (!profile.site?.trim()) return { ok: false, code: "no_site" };
  let site: string;
  try {
    site = new URL(/^https?:\/\//i.test(profile.site.trim()) ? profile.site.trim() : `https://${profile.site.trim()}`).toString();
    await guardedUrl(site, site, deps.lookup ?? systemLookup);
  } catch {
    return { ok: false, code: "site_address" };
  }
  const since = new Date(Date.now() - 24 * 3_600_000);
  const recent = await db.siteCrawl.findMany({ where: { accountId, createdAt: { gte: since } }, select: { status: true, createdAt: true } });
  if (recent.some((r) => statusOf(r) === "running")) return { ok: false, code: "running" };
  if (recent.length >= CRAWLS_PER_DAY) return { ok: false, code: "daily_limit" };
  if (limitExceeded("site-crawl", accountId, 1, START_GAP_MS)) return { ok: false, code: "wait" };
  const maxPages = clampPages(rawPages);
  const row = await db.siteCrawl.create({ data: { accountId, profileId: profile.id, site, maxPages } });
  void runCrawl(row.id, deps).catch((e) => console.error("[site-crawl]", e instanceof Error ? e.message : e));
  return { ok: true, id: row.id, maxPages };
}

function pageRow(p: CrawledPage): PageRow {
  return { url: p.url, status: p.status, title: p.title, description: p.description, h1: p.h1[0] ?? null, ms: p.ms };
}

export async function runCrawl(id: string, deps: CrawlDeps = {}): Promise<void> {
  const row = await db.siteCrawl.findUnique({ where: { id } });
  if (!row) return;
  const profile = await profileOf(row.accountId, row.profileId);
  if (!profile) {
    await db.siteCrawl.update({ where: { id }, data: { status: "failed", error: "no_profile", finishedAt: new Date() } });
    return;
  }
  try {
    const fetcher = deps.fetcher ? deps.fetcher(row.site) : guardedFetcher(row.site, deps.lookup);
    const speed = (deps.speed ?? measureSpeed)(row.site).catch(() => null);
    const extras = (deps.profileExtras ?? liveExtras)(row.accountId, row.profileId).catch(() => ({ hours: null, services: [], cities: profile.city ? [profile.city] : [] }));
    const robots = parseRobots(await readRobots(row.site, fetcher));
    let saved = 0;
    const progress = (read: number) => {
      if (read - saved < 5) return;
      saved = read;
      void db.siteCrawl.update({ where: { id }, data: { pages: read } }).catch(() => {});
    };
    const crawl = await crawlSite(row.site, fetcher, { maxPages: row.maxPages, robots, onPage: progress });
    const home = crawl.pages[0];
    if (!home || home.status === 0 || home.status >= 400 || !home.html) {
      await db.siteCrawl.update({ where: { id }, data: { status: "failed", error: home && home.status >= 400 ? "home_error" : "unreachable", pages: crawl.pages.length, finishedAt: new Date() } });
      return;
    }
    const [measured, more] = await Promise.all([speed, extras]);
    const summary = analyzeCrawl({
      start: home.url,
      pages: crawl.pages,
      profile: { name: profile.name, phone: profile.phone, address: profile.address, city: profile.city, latitude: profile.latitude, longitude: profile.longitude, ...more },
      speed: measured,
      robotsBlocked: crawl.robotsBlocked,
      leftInQueue: crawl.leftInQueue,
      stoppedEarly: crawl.stoppedEarly,
    });
    await db.siteCrawl.update({
      where: { id },
      data: { status: "done", pages: summary.pages, score: summary.score, issueCount: summary.issues.length, summaryJson: JSON.stringify(summary), pagesJson: JSON.stringify(crawl.pages.map(pageRow)), finishedAt: new Date() },
    });
    const old = await db.siteCrawl.findMany({ where: { accountId: row.accountId, profileId: row.profileId }, orderBy: { createdAt: "desc" }, skip: HISTORY, select: { id: true } });
    if (old.length) await db.siteCrawl.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  } catch (e) {
    await db.siteCrawl.update({ where: { id }, data: { status: "failed", error: "failed", finishedAt: new Date() } });
    throw e;
  }
}

export async function listCrawls(accountId: string, profileId: string): Promise<CrawlView[]> {
  const rows = await db.siteCrawl.findMany({ where: { accountId, profileId }, orderBy: { createdAt: "desc" }, take: HISTORY });
  return rows.map(view);
}

export async function crawlDetail(accountId: string, id: string): Promise<CrawlDetail | null> {
  const row = await db.siteCrawl.findFirst({ where: { id, accountId } });
  if (!row) return null;
  const summary = readSummary(row.summaryJson);
  const previous = await db.siteCrawl.findFirst({ where: { accountId, profileId: row.profileId, status: "done", createdAt: { lt: row.createdAt } }, orderBy: { createdAt: "desc" } });
  const before = previous ? readSummary(previous.summaryJson) : null;
  return {
    ...view(row),
    summary,
    pageRows: readPages(row.pagesJson),
    diff: summary && before ? diffCrawls(summary, before) : null,
    previousId: previous?.id ?? null,
  };
}

export async function crawlStatus(accountId: string, id: string, allowed: readonly string[] | null): Promise<{ status: CrawlView["status"]; pages: number } | null> {
  const found = await crawlDetail(accountId, id);
  return found && (!allowed || allowed.includes(found.profileId)) ? { status: found.status, pages: found.pages } : null;
}

export async function latestCrawl(accountId: string, profileId: string): Promise<CrawlDetail | null> {
  const row = await db.siteCrawl.findFirst({ where: { accountId, profileId }, orderBy: { createdAt: "desc" }, select: { id: true } });
  return row ? crawlDetail(accountId, row.id) : null;
}

export async function crawlsLeftToday(accountId: string): Promise<number> {
  const used = await db.siteCrawl.count({ where: { accountId, createdAt: { gte: new Date(Date.now() - 24 * 3_600_000) } } });
  return Math.max(0, CRAWLS_PER_DAY - used);
}
