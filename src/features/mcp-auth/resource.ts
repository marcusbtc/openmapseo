import { mcpResource, trimBase } from "./metadata";

export function canonicalResource(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (value.includes("#") || (url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
  const path = url.pathname === "/" ? "" : url.pathname.replace(/\/+$/, "");
  return `${url.protocol}//${url.host}${path}${url.search}`;
}

export function acceptedResources(base: string): string[] {
  return [canonicalResource(trimBase(base)), canonicalResource(mcpResource(base))].filter((value): value is string => value !== null);
}

export function resourceFor(base: string, requested: string | null | undefined): string | null {
  if (!requested) return canonicalResource(mcpResource(base));
  const canonical = canonicalResource(requested);
  return canonical && acceptedResources(base).includes(canonical) ? canonical : null;
}

export function resourceAccepted(base: string, stored: string): boolean {
  return acceptedResources(base).includes(stored);
}
