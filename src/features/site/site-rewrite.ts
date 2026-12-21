export const SITE_HEADER = "x-openmapseo-site";

export const SITE_ROUTE = "/site-page";

export function siteRewrite() {
  return { source: "/:path*", has: [{ type: "header" as const, key: SITE_HEADER }], destination: SITE_ROUTE };
}
