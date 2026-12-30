import { mcpResource, trimBase, type McpPath } from "./metadata";
import { DIRECTORY_MCP_PATH, MCP_PATH } from "./paths";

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

export function acceptedResources(base: string, paths: McpPath[] = [MCP_PATH, DIRECTORY_MCP_PATH]): string[] {
  return [trimBase(base), ...paths.map((path) => mcpResource(base, path))].map(canonicalResource).filter((value): value is string => value !== null);
}

export function resourceAccepted(base: string, stored: string, path: McpPath): boolean {
  return acceptedResources(base, [path]).includes(stored);
}
