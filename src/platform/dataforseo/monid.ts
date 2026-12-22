import type { DataForSeoCall, ProviderReply } from "@/platform/dataforseo/client";
import { inBatches, NO_RESULTS, TASK_CREATED, TASK_READY } from "@/platform/dataforseo/queue";

const MONID_API = "https://api.monid.ai";
const RUNS_IN_PARALLEL = 10;
const POLL_MS = 3_000;
const POLLS = 60;
const START_TIMEOUT_MS = 55_000;
const READ_TIMEOUT_MS = 20_000;
const STILL_RUNNING = 40602;
const GAVE_UP = 40800;

const LIVE: Record<string, string> = {
  "serp/google/maps/live/advanced": "/serp/google-maps",
  "serp/google/maps/task_post": "/serp/google-maps",
  "serp/google/organic/live/advanced": "/serp/google-organic",
  "serp/google/organic/task_post": "/serp/google-organic",
  "serp/google/ai_mode/live/advanced": "/serp/google-ai-mode",
  "ai_optimization/chat_gpt/llm_scraper/live/advanced": "/ai/chatgpt-search",
  "ai_optimization/gemini/llm_scraper/live/advanced": "/ai/gemini-search",
  "ai_optimization/claude/llm_responses/live": "/ai/claude-response",
  "ai_optimization/perplexity/llm_responses/live": "/ai/perplexity-response",
  "dataforseo_labs/google/domain_rank_overview/live": "/labs/domain-rank-overview",
  "dataforseo_labs/google/relevant_pages/live": "/labs/relevant-pages",
  "dataforseo_labs/google/domain_intersection/live": "/labs/domain-intersection",
  "backlinks/summary/live": "/backlinks/summary",
  "backlinks/backlinks/live": "/backlinks/backlinks",
  "keywords_data/google_ads/search_volume/live": "/keywords/google-ads-search-volume",
  "keywords_data/google_ads/keywords_for_keywords/live": "/keywords/google-ads-keywords-for-keywords",
  "business_data/google/my_business_info/live": "/google-business/info",
  "business_data/google/hotel_searches/live": "/google-hotels/search",
  "business_data/google/hotel_info/live/advanced": "/google-hotels/info",
};

const QUEUED: Record<string, string> = {
  "business_data/google/reviews/task_post": "/google-business/reviews",
  "business_data/google/my_business_updates/task_post": "/google-business/updates",
};

const LOCATIONS = /^keywords_data\/google_ads\/locations\/([a-z]{2})$/;
const TASK_GET = /\/task_get\/(?:advanced\/)?([^/]+)$/;
const QUEUE_ONLY_FIELDS = new Set(["priority", "tag", "postback_url", "postback_data", "pingback_url"]);
const TERMINAL = new Set(["COMPLETED", "FAILED", "BLOCKED", "STOPPED", "TIMED_OUT"]);
const RUN_FAILURE: Record<string, number> = { FAILED: 50000, BLOCKED: 40200, STOPPED: 50000, TIMED_OUT: 40800 };
const ANSWERED = new Set([TASK_READY, TASK_CREATED, NO_RESULTS, STILL_RUNNING]);

type MonidDeps = { fetch: typeof fetch; apiKey: string; wait?: (ms: number) => Promise<void> };

type Run = {
  runId?: string;
  status?: string;
  reason?: string;
  output?: unknown;
  providerResponse?: { httpStatus?: number; error?: unknown };
  price?: { amount?: { value?: number } };
  cost?: { value?: number };
  errorCode?: string;
  message?: string;
};

type Answer = { httpStatus: number; run: Run };

type Task = { id: string | null; status_code: number; status_message: string; cost: number; result: unknown[] | null };

type Outcome = { httpStatus: number; task: Task };

type Request =
  | { kind: "run"; endpoint: string; queued: boolean; inputs: unknown[] }
  | { kind: "locations"; country: string }
  | { kind: "result"; runId: string }
  | { kind: "unknown" };

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function requestOf(call: DataForSeoCall): Request {
  if (call.metodo === "GET") {
    const runId = TASK_GET.exec(call.endpoint)?.[1];
    if (runId) return { kind: "result", runId: decodeURIComponent(runId) };
    const country = LOCATIONS.exec(call.endpoint)?.[1];
    return country ? { kind: "locations", country } : { kind: "unknown" };
  }
  const inputs = Array.isArray(call.body) ? call.body : [];
  const live = LIVE[call.endpoint];
  if (live) return { kind: "run", endpoint: live, queued: false, inputs };
  const queued = QUEUED[call.endpoint];
  return queued ? { kind: "run", endpoint: queued, queued: true, inputs } : { kind: "unknown" };
}

function inputOf(task: unknown): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj(task)).filter(([field]) => !QUEUE_ONLY_FIELDS.has(field)));
}

async function send(deps: MonidDeps, path: string, body?: unknown): Promise<Answer> {
  const response = await deps.fetch(`${MONID_API}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { Authorization: `Bearer ${deps.apiKey}`, "Content-Type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(body === undefined ? READ_TIMEOUT_MS : START_TIMEOUT_MS),
  });
  const text = await response.text();
  let run: Run = {};
  try {
    run = obj(text ? JSON.parse(text) : null) as Run;
  } catch {
    run = {};
  }
  return { httpStatus: response.status, run };
}

const startRun = (deps: MonidDeps, endpoint: string, input: unknown) => send(deps, "/v1/run", { provider: "dataforseo", endpoint, input });

const readRun = (deps: MonidDeps, runId: string) => send(deps, `/v1/runs/${encodeURIComponent(runId)}`);

async function settle(deps: MonidDeps, answer: Answer): Promise<Answer> {
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let current = answer;
  for (let poll = 0; poll < POLLS && current.run.runId && current.run.status && !TERMINAL.has(current.run.status); poll += 1) {
    await wait(POLL_MS);
    current = await readRun(deps, current.run.runId);
  }
  return current;
}

function failure({ httpStatus, run }: Answer): { code: number; message: string } | null {
  if (!run.status) return { code: httpStatus >= 400 ? httpStatus * 100 : 50000, message: `Monid ${httpStatus}${run.errorCode ? ` ${run.errorCode}` : ""}${run.message ? `: ${run.message}` : ""}` };
  const failed = RUN_FAILURE[run.status];
  if (failed) return { code: failed, message: `Monid run ${run.status}${run.reason ? `: ${run.reason}` : ""}` };
  const provider = run.providerResponse?.httpStatus ?? 200;
  if (provider >= 400) return { code: provider * 100, message: `DataForSEO ${provider} through Monid: ${JSON.stringify(run.providerResponse?.error ?? null).slice(0, 200)}` };
  return null;
}

function costOf(run: Run): number {
  const charged = run.cost?.value;
  if (typeof charged === "number" && Number.isFinite(charged) && charged >= 0) return charged;
  const quoted = run.price?.amount?.value;
  return run.status && !TERMINAL.has(run.status) && typeof quoted === "number" && Number.isFinite(quoted) && quoted >= 0 ? quoted : 0;
}

function fileLink(output: unknown): string | null {
  const entries = Object.values(obj(output));
  const file = entries.length === 1 ? obj(entries[0]) : {};
  return typeof file.download_link === "string" && file.download_link.startsWith("https://") ? file.download_link : null;
}

async function resultOf(deps: MonidDeps, output: unknown): Promise<unknown[] | null> {
  const link = fileLink(output);
  const data = link ? await (await deps.fetch(link, { signal: AbortSignal.timeout(READ_TIMEOUT_MS) })).json() : output;
  if (data === null || data === undefined) return null;
  if (Array.isArray(data)) return data.length ? data : null;
  return [data];
}

async function finished(deps: MonidDeps, answer: Answer, cost: number, whileRunning: number): Promise<Outcome> {
  const id = answer.run.runId ?? null;
  const failed = failure(answer);
  if (failed) return { httpStatus: answer.httpStatus, task: { id, status_code: failed.code, status_message: failed.message, cost, result: null } };
  if (!TERMINAL.has(answer.run.status ?? "")) return { httpStatus: answer.httpStatus, task: { id, status_code: whileRunning, status_message: `Monid run ${answer.run.status ?? "unknown"}`, cost, result: null } };
  const result = await resultOf(deps, answer.run.output);
  const task = result ? { id, status_code: TASK_READY, status_message: "Ok.", cost, result } : { id, status_code: NO_RESULTS, status_message: "No Search Results.", cost, result: null };
  return { httpStatus: answer.httpStatus, task };
}

function created(answer: Answer): Outcome {
  const id = answer.run.runId ?? null;
  const failed = failure(answer);
  const cost = costOf(answer.run);
  if (failed || !id) return { httpStatus: answer.httpStatus, task: { id, status_code: failed?.code ?? 50000, status_message: failed?.message ?? "Monid returned no run", cost, result: null } };
  return { httpStatus: answer.httpStatus, task: { id, status_code: TASK_CREATED, status_message: "Task Created.", cost, result: null } };
}

async function outcomes(request: Request, deps: MonidDeps): Promise<Outcome[]> {
  if (request.kind === "unknown") return [];
  if (request.kind === "result") return [await finished(deps, await readRun(deps, request.runId), 0, STILL_RUNNING)];
  if (request.kind === "locations") {
    const answer = await startRun(deps, "/keywords/google-ads-locations", { queryParams: { country: request.country } });
    return [await finished(deps, answer, costOf(answer.run), GAVE_UP)];
  }
  return inBatches(request.inputs, RUNS_IN_PARALLEL, async (task) => {
    const answer = await startRun(deps, request.endpoint, { body: inputOf(task) });
    if (request.queued) return created(answer);
    const settled = await settle(deps, answer);
    return finished(deps, settled, costOf(settled.run), GAVE_UP);
  });
}

export async function callMonid(call: DataForSeoCall, deps: MonidDeps): Promise<ProviderReply> {
  const request = requestOf(call);
  const done = await outcomes(request, deps);
  const tasks = done.map((outcome) => outcome.task);
  const cost = tasks.reduce((sum, task) => sum + task.cost, 0);
  const failures = done.filter((outcome) => !ANSWERED.has(outcome.task.status_code));
  const counts = { cost, tasks_count: tasks.length, tasks_error: failures.length, tasks };
  if (done.length && failures.length < done.length) return { httpStatus: 200, body: { status_code: TASK_READY, status_message: "Ok.", ...counts }, error: null };
  const message = failures[0]?.task.status_message ?? (request.kind === "unknown" ? `Monid has no route for ${call.endpoint}` : "No tasks to send");
  return { httpStatus: failures[0]?.httpStatus ?? 404, body: { status_code: failures[0]?.task.status_code ?? 40400, status_message: message, ...counts }, error: message };
}
