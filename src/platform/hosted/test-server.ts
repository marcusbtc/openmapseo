import "./test-role";

import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

const network = globalThis.fetch;
export const requestsElsewhere: string[] = [];

type Json = Record<string, unknown>;
type FakeRun = { id: string; reference: string; item: string; credits: number; returned: number; status: "open" | "closing" | "closed"; answers: number };
type Answer = { status?: number; body?: unknown; headers?: Record<string, string> };
export type SeenRequest = { method: string; path: string; body: Json; token: string | null; runs: string[] };

export const PRICES = { health: { credits: 3, units: 1 }, gridPoint: { credits: 1, units: 3 }, moreKeywords: { credits: 150, units: 1 }, competitors: { credits: 15, units: 1 }, reviewDraft: { credits: 1, units: 1 }, postImage: { credits: 19, units: 1 }, connectProfile: { credits: 0, units: 1 } };
const HOUR_SECONDS = 3_600;

export const hosted = {
  balance: 100,
  prices: PRICES as Record<string, { credits: number; units: number }>,
  discount: null as { percent: number; until: string } | null,
  token: "omsat_first",
  refreshToken: "omsrt_first" as string | null,
  key: "oms_a-key-of-the-account-0123456789",
  scope: "install offline_access",
  settles: "by-answer" as "by-answer" | "never-back" | "later",
  provider: (() => ({ body: { status_code: 20000, tasks: [{ id: null, status_code: 20000, result: [{ items: [{ title: "Main bakery" }] }] }] } })) as (request: SeenRequest) => Answer | Promise<Answer>,
  before: null as ((request: SeenRequest) => Answer | null | Promise<Answer | null>) | null,
  seen: [] as SeenRequest[],
  runs: [] as FakeRun[],
};

const DEFAULTS = { ...hosted };
const error = (status: number, code: string, details: Json = {}): Answer => ({ status, body: { error: { code, message: `Fake ${code}.`, ...details } } });
const amounts = (run: FakeRun) => ({ charged: run.credits - run.returned, returned: run.returned });
const viewOf = (run: FakeRun, repeated = false) => ({ id: run.id, status: run.status, credits: run.credits, ...amounts(run), repeated, expires_at: new Date(Date.now() + 1_200_000).toISOString(), balance: hosted.balance });

export function priceOf(item: string, quantity: number): number {
  const { credits, units } = hosted.prices[item]!;
  return Math.ceil(Math.ceil((credits * quantity) / units) * (1 - (hosted.discount?.percent ?? 0) / 100));
}

export function resetHosted(change: Partial<typeof hosted> = {}): void {
  Object.assign(hosted, DEFAULTS, { seen: [], runs: [] }, change);
}

export const callsTo = (path: string) => hosted.seen.filter((request) => request.path === path);

function openRun({ item, quantity, credits, reference, again }: Json): Answer {
  const before = hosted.runs.findLast((run) => run.reference === reference);
  if (before?.status === "open") return { body: viewOf(before, true) };
  if (before && before.returned < before.credits && again !== true) return error(409, "run_closed", amounts(before));
  const price = priceOf(String(item), Number(quantity));
  if (price !== credits) return error(409, "price_changed", { credits: price });
  if (price > hosted.balance) return error(402, "insufficient_credits", { balance: hosted.balance, credits: price });
  hosted.balance -= price;
  const run: FakeRun = { id: randomUUID(), reference: String(reference), item: String(item), credits: price, returned: 0, status: "open", answers: 0 };
  hosted.runs.push(run);
  return { status: 201, body: viewOf(run) };
}

function closeRun(id: string): Answer {
  const run = hosted.runs.find((candidate) => candidate.id === id);
  if (!run) return error(404, "run_not_found");
  if (hosted.settles === "later") return { body: viewOf({ ...run, status: "closing" }) };
  if (run.status === "open") {
    run.status = "closed";
    run.returned = hosted.settles === "by-answer" && !run.answers ? run.credits : 0;
    hosted.balance += run.returned;
  }
  return { body: viewOf(run) };
}

function resumeRun(reference: unknown): Answer {
  const run = hosted.runs.findLast((candidate) => candidate.reference === reference);
  if (!run) return error(404, "run_not_found");
  return run.status === "open" ? { body: viewOf(run, true) } : error(409, "run_closed", amounts(run));
}

async function askProvider(request: SeenRequest): Promise<Answer> {
  const run = hosted.runs.find((candidate) => request.runs.includes(candidate.id) && candidate.status === "open");
  if (request.method === "POST" && !run) return error(400, "run_required");
  const answer = await hosted.provider(request);
  if (run && (answer.status ?? 200) === 200) run.answers += 1;
  return answer;
}

function oauth(path: string, body: Json): Answer {
  if (path === "/oauth/register") return { status: 201, body: { ...body, client_id: "client-1" } };
  if (path === "/oauth/revoke") return { body: {} };
  if (body.grant_type === "refresh_token" && body.refresh_token !== hosted.refreshToken) return { status: 400, body: { error: "invalid_grant" } };
  const serial = createHash("sha256").update(String(hosted.token)).digest("hex").slice(0, 12);
  hosted.token = `omsat_${serial}`;
  hosted.refreshToken = `omsrt_${serial}`;
  return { body: { access_token: hosted.token, refresh_token: hosted.refreshToken, token_type: "Bearer", expires_in: HOUR_SECONDS, scope: hosted.scope } };
}

function gateway(request: SeenRequest): Answer | Promise<Answer> {
  const path = request.path.slice("/api/gateway/v1/".length);
  if (request.token !== hosted.token && request.token !== hosted.key) return error(401, "invalid_token");
  if (path === "account") return { body: { name: "Bakery agency", email: "ada@example.com", balance: hosted.balance, active: true, buy_credits_url: `${process.env.OPENMAPSEO_HOSTED_URL}/app/purchase`, prices: hosted.prices, discount: hosted.discount } };
  if (path === "runs") return openRun(request.body);
  if (path === "runs/resume") return resumeRun(request.body.reference);
  const closing = /^runs\/([^/]+)\/close$/.exec(path)?.[1];
  return closing ? closeRun(closing) : askProvider(request);
}

async function bodyOf(message: IncomingMessage): Promise<Json> {
  const parts: Buffer[] = [];
  for await (const part of message) parts.push(part as Buffer);
  const text = Buffer.concat(parts).toString("utf8");
  if (!text) return {};
  const parsed: unknown = message.headers["content-type"]?.includes("form") ? Object.fromEntries(new URLSearchParams(text)) : JSON.parse(text);
  return Array.isArray(parsed) ? { tasks: parsed } : (parsed as Json);
}

async function handle(message: IncomingMessage, response: ServerResponse): Promise<void> {
  const token = /^Bearer (.+)$/.exec(message.headers.authorization ?? "")?.[1] ?? null;
  const runs = String(message.headers["x-gateway-run"] ?? "").split(",").filter(Boolean);
  const request: SeenRequest = { method: message.method ?? "GET", path: message.url ?? "/", body: await bodyOf(message), token, runs };
  hosted.seen.push(request);
  const early = await hosted.before?.(request);
  const { status = 200, body = {}, headers = {} } = early ?? (request.path.startsWith("/oauth/") ? oauth(request.path, request.body) : await gateway(request));
  response.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
}

export function allowOnly(base: string): void {
  globalThis.fetch = (input, init) => {
    const address = input instanceof Request ? input.url : String(input);
    if (address.startsWith(`${base}/`)) return network(input, init);
    requestsElsewhere.push(address);
    return Promise.reject(new Error("The network is off in tests."));
  };
}

export async function startHostedServer(): Promise<{ base: string; stop: () => Promise<void> }> {
  const server = createServer((message, response) => void handle(message, response).catch(() => response.destroy()));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.OPENMAPSEO_HOSTED_URL = base;
  return {
    base,
    stop: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
