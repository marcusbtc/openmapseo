import type { OAuthTarget } from "@/features/connections/oauth-targets";

export const MCP_PATH = "/api/account/mcp";
export const AUTHORIZE_PATH = "/oauth/authorize";
export const TOKEN_PATH = "/oauth/token";
export const REGISTER_PATH = "/oauth/register";
export const REVOKE_PATH = "/oauth/revoke";
export const SIGN_IN_HANDOFF_PATH = "/oauth/sign-in";
export const GOOGLE_CONNECT_PATH = "/oauth/google";
export const GOOGLE_CONNECTED_PATH = "/oauth/connected";
export const PROTECTED_RESOURCE_PATH = "/.well-known/oauth-protected-resource";
export const AUTHORIZATION_SERVER_PATH = "/.well-known/oauth-authorization-server";
export const GOOGLE_BUSINESSES_PATH = "/app/connections/businesses";
export const CONNECTED_AGENTS_PATH = "/app/connections";

export const ACCESS_TOKEN_SECONDS = 60 * 60;
export const REFRESH_TOKEN_SECONDS = 30 * 24 * 60 * 60;
export const CODE_SECONDS = 5 * 60;

export const ACCESS_TOKEN_PREFIX = "omsat_";
export const REFRESH_TOKEN_PREFIX = "omsrt_";
export const CLIENT_ID_PREFIX = "omsc_";

export const GOOGLE_TARGET: OAuthTarget = "google-empresa";
