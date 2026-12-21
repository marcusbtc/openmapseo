export type Visit = { origin: string; method: string; host: string | null; visitor: string | null; path: string; search: string };

const READS = ["GET", "HEAD"];

function visitorOnHttp(header: string | null): boolean {
  if (!header) return false;
  try {
    return (JSON.parse(header) as { scheme?: unknown } | null)?.scheme === "http";
  } catch {
    return false;
  }
}

export function canonicalAddress({ origin, method, host, visitor, path, search }: Visit): string | null {
  if (!origin.startsWith("https://") || !host || !READS.includes(method)) return null;
  const canonical = new URL(origin).host;
  const given = host.toLowerCase();
  const wrongHost = given === `www.${canonical}`;
  const wrongScheme = given === canonical && visitorOnHttp(visitor);
  return wrongHost || wrongScheme ? `${origin}${path}${search}` : null;
}
