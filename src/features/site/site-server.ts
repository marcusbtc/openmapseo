export const SITE_HOME_ROUTE = "/site-home";

export const SITE_ASSET_PREFIX = "/_astro/";

const NO_STORE = "private, no-cache, no-store, max-age=0, must-revalidate";

export function siteOrigin(port: string | undefined = process.env.SITE_PORT): string | null {
  const value = port?.trim() ?? "";
  if (!/^[0-9]{1,5}$/.test(value)) return null;
  const number = Number(value);
  return number > 0 && number < 65536 ? `http://127.0.0.1:${number}` : null;
}

export async function sitePage(origin: string, path: string): Promise<Response> {
  const upstream = await fetch(new URL(path, origin), { cache: "no-store", redirect: "manual" });
  return new Response(upstream.body, {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "text/html; charset=utf-8", "cache-control": NO_STORE },
  });
}
