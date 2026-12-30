import { mcpResource, trimBase } from "./metadata";
import { DIRECTORY_MCP_PATH } from "./paths";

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
  return [trimBase(base), mcpResource(base), mcpResource(base, DIRECTORY_MCP_PATH)].map(canonicalResource).filter((value): value is string => value !== null);
}

export function resourceAccepted(base: string, stored: string): boolean {
  return acceptedResources(base).includes(stored);
}
