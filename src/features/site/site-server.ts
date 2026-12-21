import { splitLanguage } from "@/features/site/locale-route";
import { SLUGS } from "@/features/site/resources";
import { SITE_HEADER } from "@/features/site/site-rewrite";
import { DOCS, POSTS, TOOLS } from "@/features/site/slugs";

export const SITE_PAGES = [
  "/",
  "/features",
  "/features/:feature",
  "/pricing",
  "/docs",
  "/docs/:doc",
  "/blog",
  "/blog/:post",
  "/tools/:tool",
  "/privacy",
  "/terms",
] as const;

const PAGE_VALUES: Readonly<Record<string, readonly string[]>> = { feature: SLUGS, doc: DOCS, post: POSTS, tool: TOOLS };

const NEXT_PAGES_WHEN_SIGNED_IN = ["/pricing"];

const SITE_ASSET_PREFIX = "/_astro/";

const ROUTER_HEADERS = ["rsc", "next-router-state-tree", "next-router-prefetch", "next-router-segment-prefetch", "next-url"];

const NO_STORE = "private, no-cache, no-store, max-age=0, must-revalidate";

export function siteOrigin(port: string | undefined = process.env.SITE_PORT): string | null {
  const value = port?.trim() ?? "";
  if (!/^[0-9]{1,5}$/.test(value)) return null;
  const number = Number(value);
  return number > 0 && number < 65536 ? `http://127.0.0.1:${number}` : null;
}

function pageRoute(path: string): string {
  return splitLanguage(path)?.rest ?? path;
}

function named(name: string, value: string): boolean {
  const allowed = PAGE_VALUES[name];
  return value !== "" && (!allowed || allowed.includes(value));
}

function matches(pattern: string, route: string): boolean {
  const wanted = pattern.split("/");
  const given = route.split("/");
  return wanted.length === given.length && wanted.every((part, index) => (part.startsWith(":") ? named(part.slice(1), given[index]) : part === given[index]));
}

export function siteServes(path: string, pages: readonly string[] = SITE_PAGES): boolean {
  if (path.startsWith(SITE_ASSET_PREFIX)) return true;
  const route = pageRoute(path);
  return pages.some((pattern) => matches(pattern, route));
}

export function isSiteHome(target: SiteTarget): boolean {
  return pageRoute(target.path) === "/";
}

export function markForSite(headers: Headers, path: string, search: string, signedIn: boolean) {
  if (!siteOrigin() || !siteServes(path)) return;
  if (signedIn && NEXT_PAGES_WHEN_SIGNED_IN.includes(pageRoute(path))) return;
  headers.set(SITE_HEADER, `${path}${search}`);
  for (const name of ROUTER_HEADERS) headers.delete(name);
}

export type SiteTarget = { path: string; search: string };

export function siteTarget(marker: string | null): SiteTarget | null {
  if (!marker?.startsWith("/") || marker.startsWith("//")) return null;
  const { pathname, search } = new URL(marker, "http://site.invalid");
  return siteServes(pathname) ? { path: pathname, search } : null;
}

export async function sitePage(origin: string, target: SiteTarget): Promise<Response> {
  const upstream = await fetch(new URL(`${target.path}${target.search}`, origin), { cache: "no-store", redirect: "manual" });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "text/html; charset=utf-8",
      "cache-control": upstream.headers.get("cache-control") ?? NO_STORE,
    },
  });
}
