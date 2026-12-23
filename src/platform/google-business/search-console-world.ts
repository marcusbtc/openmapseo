import { SC } from "./search-console-api";

const PROPERTY = "sc-domain:";
const QUERY = /\/sites\/([^/]+)\/searchAnalytics\/query$/;

export function searchConsoleOf(domains: readonly string[], asked: string[] = []): typeof fetch {
  return async (address, init) => {
    const url = String(address);
    if (url === `${SC}/sites`) return Response.json({ siteEntry: domains.map((domain) => ({ siteUrl: `${PROPERTY}${domain}`, permissionLevel: "siteOwner" })) });
    const property = QUERY.exec(url)?.[1];
    if (!url.startsWith(SC) || !property) throw new Error(`unexpected request to ${url}`);
    const domain = decodeURIComponent(property).slice(PROPERTY.length);
    const { dimensions } = JSON.parse(String(init?.body)) as { dimensions?: string[] };
    asked.push(domain);
    const key = { query: `google search of ${domain}`, page: `https://${domain}/bread`, date: "2026-12-01" }[dimensions?.[0] ?? "date"];
    return Response.json({ rows: [{ ...(dimensions ? { keys: [key] } : {}), clicks: 3, impressions: 90, ctr: 0.03, position: 6 }] });
  };
}
