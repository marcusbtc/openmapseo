import { AGENT_SCOPES, withOfflineScope } from "@/platform/auth/agents/agent-rules";
import { redirectUriProblem } from "@/platform/auth/agents/redirect-uri";

export type Registration = { metadata: Record<string, unknown> };
export type RegistrationFailure = { error: "invalid_redirect_uri" | "invalid_client_metadata"; description: string };

const MAX_REDIRECT_URIS = 10;
const MAX_NAME_LENGTH = 80;
const DEFAULT_NAME = "MCP client";
const GRANT_TYPES = ["authorization_code", "refresh_token"];
const RESPONSE_TYPES = ["code"];
const PUBLIC_CLIENT = "none";

const metadataFailure = (description: string): RegistrationFailure => ({ error: "invalid_client_metadata", description });

function cleanName(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_NAME;
  const name = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME_LENGTH);
  return name || DEFAULT_NAME;
}

function cleanUri(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 500) return null;
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function supported(value: unknown, allowed: readonly string[], needed: string): string[] | null {
  if (value === undefined || value === null) return [...allowed];
  if (!Array.isArray(value) || !value.includes(needed)) return null;
  return allowed.filter((item) => value.includes(item));
}

function given(metadata: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(metadata).filter(([, value]) => value !== undefined && value !== null && value !== ""));
}

export function answeredScope(kept: string, asked: unknown): string {
  const named = typeof asked === "string" ? asked.split(" ") : [];
  const answered = new Set<string>([...AGENT_SCOPES, ...named]);
  return kept
    .split(" ")
    .filter((scope) => answered.has(scope))
    .join(" ");
}

export function parseRegistration(body: unknown): Registration | RegistrationFailure {
  if (!body || typeof body !== "object" || Array.isArray(body)) return metadataFailure("The body must be a JSON object.");
  const metadata = body as Record<string, unknown>;
  const uris = metadata.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0) return { error: "invalid_redirect_uri", description: "redirect_uris needs at least one URI." };
  if (uris.length > MAX_REDIRECT_URIS) return { error: "invalid_redirect_uri", description: `redirect_uris takes at most ${MAX_REDIRECT_URIS} URIs.` };
  for (const uri of uris) {
    const problem = redirectUriProblem(uri);
    if (problem) return { error: "invalid_redirect_uri", description: `${String(uri).slice(0, 200)} ${problem}.` };
  }
  const grantTypes = supported(metadata.grant_types, GRANT_TYPES, "authorization_code");
  if (!grantTypes) return metadataFailure("grant_types must include authorization_code. The server supports authorization_code and refresh_token.");
  const responseTypes = supported(metadata.response_types, RESPONSE_TYPES, "code");
  if (!responseTypes) return metadataFailure("response_types must include code.");
  const scope = typeof metadata.scope === "string" ? withOfflineScope(metadata.scope) : metadata.scope;
  return {
    metadata: given({
      client_name: cleanName(metadata.client_name),
      client_uri: cleanUri(metadata.client_uri),
      redirect_uris: [...new Set(uris as string[])],
      grant_types: grantTypes,
      response_types: responseTypes,
      token_endpoint_auth_method: metadata.token_endpoint_auth_method || PUBLIC_CLIENT,
      jwks: metadata.jwks,
      jwks_uri: metadata.jwks_uri,
      scope,
    }),
  };
}
