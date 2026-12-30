import { ACCOUNT_SCOPES } from "./account-scopes";
import { AUTH_BASE_PATH } from "@/platform/auth/better-auth";

import { OFFLINE_SCOPE } from "./oauth-scopes";
import { AUTHORIZE_PATH, DIRECTORY_MCP_PATH, MCP_PATH, PROTECTED_RESOURCE_PATH, REGISTER_PATH, REVOKE_PATH, TOKEN_PATH } from "./paths";

const ADVERTISED_SCOPES = [...ACCOUNT_SCOPES, OFFLINE_SCOPE];
const DIRECTORY_SCOPES = ADVERTISED_SCOPES.filter((scope) => scope !== "billing");
const CLIENT_AUTH_METHODS = ["none", "client_secret_post", "client_secret_basic"];

export function trimBase(base: string): string {
  return base.replace(/\/+$/, "");
}

export type McpPath = typeof MCP_PATH | typeof DIRECTORY_MCP_PATH;

export function mcpResource(base: string, path: McpPath = MCP_PATH): string {
  return `${trimBase(base)}${path}`;
}

const scopesAt = (path: McpPath) => (path === DIRECTORY_MCP_PATH ? DIRECTORY_SCOPES : ADVERTISED_SCOPES);

function agentIssuer(base: string): string {
  return `${trimBase(base)}${AUTH_BASE_PATH}`;
}

export function resourceMetadataUrl(base: string, path: McpPath = MCP_PATH): string {
  return `${trimBase(base)}${PROTECTED_RESOURCE_PATH}${path}`;
}

export function protectedResourceMetadata(base: string, resource: string, path: McpPath = MCP_PATH) {
  return {
    resource,
    authorization_servers: [agentIssuer(base)],
    scopes_supported: scopesAt(path),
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
    token_endpoint_auth_methods_supported: CLIENT_AUTH_METHODS,
    revocation_endpoint_auth_methods_supported: CLIENT_AUTH_METHODS,
    authorization_response_iss_parameter_supported: true,
  };
}

export function bearerChallenge(base: string, path: McpPath, error?: "invalid_token"): string {
  const parts = [`resource_metadata="${resourceMetadataUrl(base, path)}"`, `scope="${scopesAt(path).join(" ")}"`];
  if (error) parts.push(`error="${error}"`);
  return `Bearer ${parts.join(", ")}`;
}
