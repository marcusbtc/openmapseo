type Item = Record<string, unknown>;

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

function hostOf(raw: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) ? host : null;
  } catch {
    return null;
  }
}

const isGoogle = (host: string | null): boolean => host !== null && /(^|\.)google\.[a-z.]+$/.test(host);

export function isSearchRedirect(url: string): boolean {
  try {
    const parsed = new URL(url);
    return isGoogle(parsed.hostname.toLowerCase().replace(/^www\./, "")) && /^\/(goto|url)$/.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function resultHost(item: Item): string | null {
  const url = text(item.url);
  const redirect = url ? isSearchRedirect(url) : false;
  const domain = hostOf(text(item.domain));
  if (domain && !(redirect && isGoogle(domain))) return domain;
  if (url && !redirect) return hostOf(url);
  const crumb = text(item.breadcrumb).split("›")[0]?.trim() ?? "";
  return /^https?:\/\//i.test(crumb) ? hostOf(crumb) : null;
}
