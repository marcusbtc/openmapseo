import "server-only";

import { logError } from "@/platform/observability/errors";

import { readConnection, replaceConnection, type HostedConnection, type StoredConnection } from "./connection";
import { redrawScreen } from "./redraw";
import { holdHostedState, hostedState } from "./state";

const EARLY_MS = 60_000;
const LEASE_MS = 40_000;
const OAUTH_TIMEOUT_MS = 30_000;
const TURN_MS = 250;
const GRANT_IS_OVER = new Set(["invalid_grant", "invalid_client", "unauthorized_client"]);
const SIGN_IN_AGAIN = new Set(["invalid_token", "missing_scope"]);

export type HostedFailure = { kind: "off" | "ended" | "down" | "refused"; status: number; code: string; details: Record<string, unknown> };
export type HostedAnswer = { ok: true; body: Record<string, unknown> } | { ok: false; failure: HostedFailure };
export type HostedCall = { method?: "GET" | "POST"; body?: unknown; headers?: Record<string, string>; timeoutMs: number; fetcher?: typeof fetch };

type Tokens = { token: string; refreshToken: string | null; expiresAt: number };
type Renewal = { at?: Promise<StoredConnection | HostedFailure> };

const RENEWAL = Symbol.for("openmapseo.hosted-renewal");
const renewal = ((globalThis as { [RENEWAL]?: Renewal })[RENEWAL] ??= {});

const failed = (kind: HostedFailure["kind"], status = 0, code: string = kind, details: Record<string, unknown> = {}): HostedFailure => ({ kind, status, code, details });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function send(url: string, init: RequestInit, timeoutMs: number, fetcher: typeof fetch): Promise<{ status: number; body: unknown } | null> {
  try {
    const response = await fetcher(url, { ...init, redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    const text = await response.text();
    return { status: response.status, body: text.trim() ? JSON.parse(text) : null };
  } catch {
    return null;
  }
}

type OAuthBody = { form: Record<string, string> } | { json: Record<string, unknown> };

export async function askOAuth(base: string, path: string, body: OAuthBody, fetcher: typeof fetch = fetch): Promise<{ status: number; body: unknown } | null> {
  const [type, text] = "form" in body ? ["application/x-www-form-urlencoded", new URLSearchParams(body.form).toString()] : ["application/json", JSON.stringify(body.json)];
  return send(`${base}${path}`, { method: "POST", headers: { "content-type": type, accept: "application/json" }, body: text }, OAUTH_TIMEOUT_MS, fetcher);
}

export function tokensOf(body: unknown, now = Date.now()): Tokens | null {
  if (!isRecord(body) || typeof body.access_token !== "string" || !body.access_token) return null;
  const seconds = typeof body.expires_in === "number" && body.expires_in > 0 ? body.expires_in : 3_600;
  return { token: body.access_token, refreshToken: typeof body.refresh_token === "string" ? body.refresh_token : null, expiresAt: now + seconds * 1_000 };
}

async function endConnection(stored: StoredConnection): Promise<HostedFailure> {
  await replaceConnection(stored, { ended: true, renewingAt: null });
  return failed("ended");
}

async function exchangeRefreshToken(held: StoredConnection, fetcher: typeof fetch): Promise<StoredConnection | HostedFailure> {
  const { base, refreshToken, clientId } = held.connection;
  if (!refreshToken || !clientId) return endConnection(held);
  const answer = await askOAuth(base, "/oauth/token", { form: { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId } }, fetcher);
  const tokens = answer?.status === 200 ? tokensOf(answer.body) : null;
  if (tokens) return (await replaceConnection(held, { ...tokens, refreshToken: tokens.refreshToken ?? refreshToken, renewingAt: null })) ?? failed("down");
  if (isRecord(answer?.body) && GRANT_IS_OVER.has(String(answer.body.error))) return endConnection(held);
  await replaceConnection(held, { renewingAt: null });
  return failed("down", answer?.status);
}

async function renewed(refused: string, fetcher: typeof fetch): Promise<StoredConnection | HostedFailure> {
  const deadline = Date.now() + LEASE_MS;
  while (Date.now() < deadline) {
    const stored = await readConnection();
    if (!stored) return failed("off");
    if (stored.connection.ended) return failed("ended");
    if (stored.connection.token !== refused) return stored;
    const free = Date.now() - (stored.connection.renewingAt ?? 0) > LEASE_MS;
    const held = free ? await replaceConnection(stored, { renewingAt: Date.now() }) : null;
    if (held) return exchangeRefreshToken(held, fetcher);
    await wait(TURN_MS);
  }
  return failed("down");
}

function renew(refused: string, fetcher: typeof fetch): Promise<StoredConnection | HostedFailure> {
  renewal.at ??= renewed(refused, fetcher).finally(() => {
    renewal.at = undefined;
  });
  return renewal.at;
}

const isFailure = (value: StoredConnection | HostedFailure): value is HostedFailure => "kind" in value;

function read(answer: { status: number; body: unknown } | null): HostedAnswer {
  if (!answer || !isRecord(answer.body)) return { ok: false, failure: failed("down", answer?.status) };
  const { status, body } = answer;
  if (isRecord(body.error)) {
    const { code, ...details } = body.error;
    return { ok: false, failure: failed("refused", status, typeof code === "string" ? code : "unknown", details) };
  }
  return status >= 200 && status < 300 ? { ok: true, body } : { ok: false, failure: failed("down", status) };
}

export async function askAs({ base, token }: Pick<HostedConnection, "base" | "token">, path: string, { method = "GET", body, headers, timeoutMs, fetcher = fetch }: HostedCall): Promise<HostedAnswer> {
  const init: RequestInit = { method, headers: { ...headers, authorization: `Bearer ${token}`, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) };
  return read(await send(`${base}/api/gateway/v1/${path}`, init, timeoutMs, fetcher));
}

const refusedWith = (answer: HostedAnswer, codes: ReadonlySet<string>) => !answer.ok && answer.failure.kind === "refused" && codes.has(answer.failure.code);
const isOver = ({ expiresAt }: HostedConnection) => expiresAt !== null && expiresAt - EARLY_MS < Date.now();

async function askRenewing(path: string, call: HostedCall): Promise<HostedAnswer> {
  const fetcher = call.fetcher ?? fetch;
  const stored = await readConnection();
  if (!stored) return { ok: false, failure: failed("off") };
  if (stored.connection.ended) return { ok: false, failure: failed("ended") };
  let current: StoredConnection | HostedFailure = isOver(stored.connection) ? await renew(stored.connection.token, fetcher) : stored;
  if (isFailure(current)) return { ok: false, failure: current };
  let answer = await askAs(current.connection, path, call);
  if (current.connection.kind === "oauth" && refusedWith(answer, new Set(["invalid_token"]))) {
    current = await renew(current.connection.token, fetcher);
    if (isFailure(current)) return { ok: false, failure: current };
    answer = await askAs(current.connection, path, call);
  }
  return refusedWith(answer, SIGN_IN_AGAIN) ? { ok: false, failure: await endConnection(current) } : answer;
}

export async function askHosted(path: string, call: HostedCall): Promise<HostedAnswer> {
  const answer = await askRenewing(path, call).catch((error: unknown): HostedAnswer => {
    logError(error, { metodo: call.method ?? "GET", rota: `openmapseo.com/${path}`, tipo: "hosted" });
    return { ok: false, failure: failed("down") };
  });
  if (!answer.ok && answer.failure.kind === "ended") {
    holdHostedState({ ...hostedState(), link: "ended" });
    redrawScreen();
  }
  return answer;
}
