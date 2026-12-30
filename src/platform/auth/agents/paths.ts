import type { OAuthTarget } from "@/platform/google-connection/oauth-targets";

export const MCP_PATH = "/api/account/mcp";
export const DIRECTORY_MCP_PATH = "/api/account/mcp/directory";
export const AUTHORIZE_PATH = "/oauth/authorize";
export const TOKEN_PATH = "/oauth/token";
export const REGISTER_PATH = "/oauth/register";
export const REVOKE_PATH = "/oauth/revoke";
export const SIGN_IN_HANDOFF_PATH = "/oauth/sign-in";
export const GOOGLE_CONNECT_PATH = "/oauth/google";
export const GOOGLE_CONNECTED_PATH = "/oauth/connected";
export const APPROVAL_PATH = "/oauth/approval";
export const PROTECTED_RESOURCE_PATH = "/.well-known/oauth-protected-resource";
export const GOOGLE_BUSINESSES_PATH = "/app/connections/businesses";
export const CONNECTED_AGENTS_PATH = "/app/connections";



export const GOOGLE_TARGET: OAuthTarget = "google-empresa";
