import { readPage, type PageFacts } from "./page";
import type { RobotsRules } from "./robots";

export const CRAWL_DEFAULT_PAGES = 50;
export const CRAWL_MAX_PAGES = 200;
export const CRAWL_MIN_PAGES = 5;
export const CRAWL_CONCURRENCY = 2;
export const CRAWL_DEADLINE_MS = 10 * 60_000;
const DEFAULT_GAP_MS = 250;
const MAX_GAP_MS = 5_000;

export type FetchAnswer = { url: string; status: number; contentType: string; body: string; ms: number };
export type Fetcher = (url: string) => Promise<FetchAnswer>;

export type CrawlOptions = {
  maxPages: number;
  robots: RobotsRules;
  concurrency?: number;
  deadlineMs?: number;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  onPage?: (read: number) => void;
};

export type CrawledPage = PageFacts & { from: string | null };

export type CrawlOutcome = { pages: CrawledPage[]; robotsBlocked: number; leftInQueue: number; stoppedEarly: boolean };

const FILE = /\.(pdf|jpe?g|png|gif|webp|avif|svg|ico|zip|rar|7z|gz|mp4|mov|webm|mp3|wav|docx?|xlsx?|pptx?|csv|txt|xml|json|css|js|woff2?|ttf|eot)$/i;

export const hostKey = (host: string) => host.toLowerCase().replace(/^www\./, "");

export function pageKey(url: string): string {
  const u = new URL(url);
  u.hash = "";
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : u.pathname;
  return `${hostKey(u.hostname)}${path}${u.search}`;
}

export function sameSite(url: string, start: string): boolean {
  try {
    return hostKey(new URL(url).hostname) === hostKey(new URL(start).hostname);
  } catch {
    return false;
  }
}

export function clampPages(raw: unknown): number {
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  if (!Number.isFinite(n)) return CRAWL_DEFAULT_PAGES;
  return Math.min(CRAWL_MAX_PAGES, Math.max(CRAWL_MIN_PAGES, Math.round(n)));
}

export async function crawlSite(start: string, fetcher: Fetcher, options: CrawlOptions): Promise<CrawlOutcome> {
  const now = options.now ?? Date.now;
  const wait = options.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const deadline = now() + (options.deadlineMs ?? CRAWL_DEADLINE_MS);
  const gap = Math.min(MAX_GAP_MS, Math.max(DEFAULT_GAP_MS, (options.robots.delaySeconds ?? 0) * 1000));
  const workers = Math.max(1, Math.min(CRAWL_CONCURRENCY, options.concurrency ?? CRAWL_CONCURRENCY));
  const queue: Array<{ url: string; from: string | null }> = [{ url: start, from: null }];
  const seen = new Set<string>([pageKey(start)]);
  const pages: CrawledPage[] = [];
  let robotsBlocked = 0;
  let stoppedEarly = false;
  let started = 0;
  let inFlight = 0;

  const take = (): { url: string; from: string | null } | null => {
    while (queue.length) {
      const next = queue.shift()!;
      const u = new URL(next.url);
      if (!options.robots.allowed(`${u.pathname}${u.search}`)) {
        robotsBlocked += 1;
        continue;
      }
      return next;
    }
    return null;
  };

  const enqueue = (page: CrawledPage) => {
    if (!page.html || page.status >= 400) return;
    for (const link of page.links) {
      if (!sameSite(link, start)) continue;
      const path = new URL(link).pathname;
      if (FILE.test(path)) continue;
      const key = pageKey(link);
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({ url: link, from: page.url });
    }
  };

  async function worker(index: number) {
    if (index) await wait(gap / 2);
    for (;;) {
      if (started >= options.maxPages) return;
      if (now() > deadline) {
        stoppedEarly = true;
        return;
      }
      const next = take();
      if (!next) {
        if (inFlight === 0) return;
        await wait(50);
        continue;
      }
      started += 1;
      inFlight += 1;
      let page: CrawledPage;
      try {
        const answer = await fetcher(next.url);
        page = { ...readPage({ url: answer.url, status: answer.status, ms: answer.ms, contentType: answer.contentType, body: answer.body }), from: next.from };
        if (answer.url !== next.url) seen.add(pageKey(answer.url));
      } catch {
        page = { ...readPage({ url: next.url, status: 0, ms: 0, contentType: "", body: "" }), from: next.from };
      }
      inFlight -= 1;
      pages.push(page);
      options.onPage?.(pages.length);
      enqueue(page);
      await wait(gap);
    }
  }

  await Promise.all(Array.from({ length: workers }, (_, i) => worker(i)));
  return { pages, robotsBlocked, leftInQueue: queue.length, stoppedEarly };
}
