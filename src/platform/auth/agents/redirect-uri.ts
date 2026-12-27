const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_URI_LENGTH = 2000;
const RESERVED_SCHEMES = new Set(["http:", "https:", "ws:", "wss:", "file:", "ftp:", "mailto:", "javascript:", "data:", "vbscript:", "blob:", "about:", "view-source:"]);

function parse(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isAppUrl(url: URL): boolean {
  if (RESERVED_SCHEMES.has(url.protocol) || !url.pathname.startsWith("/")) return false;
  return url.hostname.length > 0 || (url.protocol.includes(".") && !url.href.startsWith(`${url.protocol}//`));
}

function isLoopbackUrl(url: URL): boolean {
  return url.protocol === "http:" && LOOPBACK_HOSTS.has(url.hostname);
}

export function redirectUriProblem(value: unknown): string | null {
  if (typeof value !== "string" || value.length === 0) return "is empty";
  if (value.length > MAX_URI_LENGTH) return "is too long";
  const url = parse(value);
  if (!url) return "is not an absolute URL";
  if (value.includes("#")) return "has a fragment";
  if (url.username || url.password) return "has credentials";
  if (url.protocol === "https:" || isLoopbackUrl(url) || isAppUrl(url)) return null;
  return "must use https, http on localhost or 127.0.0.1, or an app link with a host and a path";
}

export function isLocalRedirect(value: string): boolean {
  const url = parse(value);
  return !!url && (isLoopbackUrl(url) || isAppUrl(url));
}

export function redirectHost(value: string): string {
  const url = parse(value);
  if (!url) return value;
  if (!isAppUrl(url)) return url.host;
  return url.host ? `${url.protocol}//${url.host}` : url.protocol;
}

export function redirectUriMatches(registered: readonly string[], requested: string): boolean {
  if (redirectUriProblem(requested)) return false;
  if (registered.includes(requested)) return true;
  const asked = parse(requested);
  if (!asked || !isLoopbackUrl(asked)) return false;
  return registered.some((candidate) => {
    const url = parse(candidate);
    return !!url && isLoopbackUrl(url) && url.hostname === asked.hostname && url.pathname === asked.pathname && url.search === asked.search;
  });
}
