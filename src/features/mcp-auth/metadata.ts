import { ACCOUNT_SCOPES } from "@/features/account-api/scopes";
import { AUTH_BASE_PATH } from "@/platform/auth/better-auth";

import { OFFLINE_SCOPE } from "./oauth-scopes";
import { AUTHORIZATION_SERVER_PATH, AUTHORIZE_PATH, MCP_PATH, PROTECTED_RESOURCE_PATH, REGISTER_PATH, REVOKE_PATH, TOKEN_PATH } from "./paths";

const ADVERTISED_SCOPES = [...ACCOUNT_SCOPES, OFFLINE_SCOPE];

export function trimBase(base: string): string {
  return base.replace(/\/+$/, "");
}

export function mcpResource(base: string): string {
  return `${trimBase(base)}${MCP_PATH}`;
}

export function agentIssuer(base: string): string {
  return `${trimBase(base)}${AUTH_BASE_PATH}`;
}

export function resourceMetadataUrl(base: string): string {
  return `${trimBase(base)}${PROTECTED_RESOURCE_PATH}${MCP_PATH}`;
}

export function authorizationServerMetadataUrl(base: string): string {
  return `${trimBase(base)}${AUTHORIZATION_SERVER_PATH}${AUTH_BASE_PATH}`;
}

export function protectedResourceMetadata(base: string, resource: string) {
  return {
    resource,
    authorization_servers: [agentIssuer(base)],
    scopes_supported: ADVERTISED_SCOPES,
    bearer_methods_supported: ["header"],
    resource_name: "Open Map SEO",
  };
}

export function authorizationServerMetadata(base: string) {
  const site = trimBase(base);
  return {
    issuer: agentIssuer(site),
    authorization_endpoint: `${site}${AUTHORIZE_PATH}`,
    token_endpoint: `${site}${TOKEN_PATH}`,
    registration_endpoint: `${site}${REGISTER_PATH}`,
    revocation_endpoint: `${site}${REVOKE_PATH}`,
    scopes_supported: ADVERTISED_SCOPES,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    authorization_response_iss_parameter_supported: true,
  };
}

export function bearerChallenge(base: string, error?: "invalid_token"): string {
  const parts = [`resource_metadata="${resourceMetadataUrl(base)}"`, `scope="${ADVERTISED_SCOPES.join(" ")}"`];
  if (error) parts.push(`error="${error}"`);
  return `Bearer ${parts.join(", ")}`;
}
