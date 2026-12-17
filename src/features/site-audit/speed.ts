import type { Speed } from "./analyze";

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export const PSI = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

export function readPsi(body: unknown): Speed | null {
  const lh = (body as { lighthouseResult?: { categories?: { performance?: { score?: unknown } }; audits?: Record<string, { numericValue?: unknown }> } } | null)
    ?.lighthouseResult;
  const score = lh?.categories?.performance?.score;
  if (typeof score !== "number" || !Number.isFinite(score)) return null;
  const lcp = lh?.audits?.["largest-contentful-paint"]?.numericValue;
  return { source: "psi", score: Math.round(score * 100), lcpMs: typeof lcp === "number" && Number.isFinite(lcp) ? Math.round(lcp) : null };
}

export async function measureSpeed(url: string, { chave = process.env.PAGESPEED_API_KEY?.trim(), fetch: f = fetch }: { chave?: string; fetch?: Fetch } = {}): Promise<Speed | null> {
  const u = new URL(PSI);
  u.searchParams.set("url", url);
  u.searchParams.set("strategy", "mobile");
  u.searchParams.set("category", "performance");
  if (chave) u.searchParams.set("key", chave);
  try {
    const r = await f(u.toString(), { signal: AbortSignal.timeout(60_000), cache: "no-store", headers: { Accept: "application/json" } });
    if (!r.ok) return null;
    return readPsi(await r.json());
  } catch {
    return null;
  }
}
