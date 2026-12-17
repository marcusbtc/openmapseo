const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const MAX_URI_LENGTH = 2000;
const EDITOR_SCHEMES = new Set(["cursor:", "vscode:", "vscode-insiders:"]);

function parse(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function isEditorUrl(url: URL): boolean {
  return EDITOR_SCHEMES.has(url.protocol) && url.hostname.length > 0;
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
  if (url.protocol === "https:" || isLoopbackUrl(url) || isEditorUrl(url)) return null;
  return "must use https, http on localhost or 127.0.0.1, or a code editor link (cursor, vscode)";
}

export function isLoopbackRedirect(value: string): boolean {
  const url = parse(value);
  return !!url && isLoopbackUrl(url);
}

export function redirectHost(value: string): string {
  return parse(value)?.host ?? value;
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
