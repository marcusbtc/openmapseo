import { redirectUriProblem } from "./redirect-uri";

export type Registration = { name: string; uri: string | null; redirectUris: string[] };
export type RegistrationFailure = { error: "invalid_redirect_uri" | "invalid_client_metadata"; description: string };

const MAX_REDIRECT_URIS = 10;
const MAX_NAME_LENGTH = 80;
const DEFAULT_NAME = "MCP client";
const GRANT_TYPES = ["authorization_code", "refresh_token"];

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

function onlyFrom(value: unknown, allowed: readonly string[]): boolean {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string" && allowed.includes(item));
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
  if (metadata.grant_types !== undefined && (!onlyFrom(metadata.grant_types, GRANT_TYPES) || !(metadata.grant_types as string[]).includes("authorization_code"))) {
    return metadataFailure("grant_types may only be authorization_code and refresh_token.");
  }
  if (metadata.response_types !== undefined && !onlyFrom(metadata.response_types, ["code"])) return metadataFailure("response_types may only be code.");
  return { name: cleanName(metadata.client_name), uri: cleanUri(metadata.client_uri), redirectUris: [...new Set(uris as string[])] };
}

export function registrationAnswer(client: { clientId: string; name: string; uri: string | null; redirectUris: string[] }, issuedAt: Date) {
  return {
    client_id: client.clientId,
    client_id_issued_at: Math.floor(issuedAt.getTime() / 1000),
    client_name: client.name,
    ...(client.uri ? { client_uri: client.uri } : {}),
    redirect_uris: client.redirectUris,
    grant_types: GRANT_TYPES,
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  };
}
