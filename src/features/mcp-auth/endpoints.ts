import "server-only";

import { NextResponse } from "next/server";

import { AUTH_BASE_PATH, CONSENT_PAGE } from "@/platform/auth/better-auth";
import { authServer } from "@/platform/auth/server";
import { publicUrl } from "@/platform/config";

import { withOfflineScope } from "@/platform/auth/agents/agent-rules";
import { AUTHORIZE_LIMIT, clientIp, CORS, oauthError, overLimit, rateLimited, REGISTER_LIMIT, TOKEN_LIMIT, type Limit } from "./http";
import { answeredScope, parseRegistration } from "./registration";

export const PLUGIN_PATHS = {
  authorize: "/oauth2/authorize",
  token: "/oauth2/token",
  register: "/oauth2/register",
  revoke: "/oauth2/revoke",
} as const;

const LIMITS: Record<string, Limit> = {
  [PLUGIN_PATHS.register]: REGISTER_LIMIT,
  [PLUGIN_PATHS.token]: TOKEN_LIMIT,
  [PLUGIN_PATHS.revoke]: TOKEN_LIMIT,
  [PLUGIN_PATHS.authorize]: AUTHORIZE_LIMIT,
};

const CORS_PATHS = new Set<string>([PLUGIN_PATHS.register, PLUGIN_PATHS.token, PLUGIN_PATHS.revoke]);

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export const REGISTRATION_MAX_BYTES = 16 * 1024;

function tooLarge(): Response {
  return oauthError("invalid_client_metadata", `The registration body is larger than ${REGISTRATION_MAX_BYTES / 1024} KB.`, 413);
}

function joined(chunks: Uint8Array[], size: number): Uint8Array<ArrayBuffer> {
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return body;
}

async function cappedBody(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null> {
  const declared = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > max) return null;
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    size += read.value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(read.value);
  }
  return joined(chunks, size);
}

function parsedJson(body: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(body));
  } catch {
    return null;
  }
}

async function withAnsweredScope(response: Response, asked: unknown): Promise<Response> {
  const client = (await response.clone().json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof client?.scope !== "string") return response;
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  return new Response(JSON.stringify({ ...client, scope: answeredScope(client.scope, asked) }), { status: response.status, headers });
}

async function registerClient(request: Request): Promise<Response> {
  const body = await cappedBody(request, REGISTRATION_MAX_BYTES);
  if (!body) return tooLarge();
  const parsed = parseRegistration(parsedJson(body));
  if ("error" in parsed) return oauthError(parsed.error, parsed.description);
  const headers = new Headers(request.headers);
  headers.delete("content-length");
  const checked = new Request(request.url, { method: request.method, headers, body: JSON.stringify(parsed.metadata) });
  return withAnsweredScope(await authServer().handler(checked), parsed.metadata.scope);
}

async function limited(request: Request, path: string): Promise<Response | null> {
  const limit = LIMITS[path];
  if (!limit || request.method === "OPTIONS") return null;
  const ip = clientIp(request.headers);
  if (!overLimit(limit, ip)) return null;
  if (path === PLUGIN_PATHS.authorize) return NextResponse.redirect(`${await publicUrl(request)}${CONSENT_PAGE}?busy=1`, 303);
  return rateLimited(limit, ip);
}

async function unknownTokenRevoked(response: Response): Promise<Response> {
  if (response.status !== 400) return response;
  const body = (await response.clone().json().catch(() => null)) as { error?: unknown; error_description?: unknown } | null;
  return body?.error === "invalid_request" && body.error_description === "token not found" ? new Response(null, { status: 200 }) : response;
}

export async function authHandler(request: Request): Promise<Response> {
  const path = new URL(request.url).pathname.slice(AUTH_BASE_PATH.length);
  const refused = await limited(request, path);
  if (refused) return refused;
  const answered = path === PLUGIN_PATHS.register && request.method === "POST" ? await registerClient(request) : await authServer().handler(request);
  const response = path === PLUGIN_PATHS.revoke ? await unknownTokenRevoked(answered) : answered;
  return CORS_PATHS.has(path) ? withCors(response) : response;
}

async function forwardedBody(request: Request, pluginPath: string): Promise<BodyInit | null | undefined> {
  if (request.method === "GET" || request.method === "HEAD") return undefined;
  if (pluginPath === PLUGIN_PATHS.register) return cappedBody(request, REGISTRATION_MAX_BYTES);
  return request.arrayBuffer();
}

async function forwarded(request: Request, pluginPath: string, rewrite?: (url: URL) => void): Promise<Request | Response> {
  const url = new URL(request.url);
  const target = new URL(`${AUTH_BASE_PATH}${pluginPath}${url.search}`, url.origin);
  rewrite?.(target);
  const body = await forwardedBody(request, pluginPath);
  if (body === null) return tooLarge();
  return new Request(target, { method: request.method, headers: request.headers, body });
}

async function handleForwarded(target: Request | Response): Promise<Response> {
  return target instanceof Response ? target : authHandler(target);
}

export async function aliasEndpoint(request: Request, pluginPath: string): Promise<Response> {
  return handleForwarded(await forwarded(request, pluginPath));
}

export async function authorizeEndpoint(request: Request): Promise<Response> {
  return handleForwarded(
    await forwarded(request, PLUGIN_PATHS.authorize, (target) => {
      const scope = withOfflineScope(target.searchParams.get("scope"));
      if (scope) target.searchParams.set("scope", scope);
    }),
  );
}
