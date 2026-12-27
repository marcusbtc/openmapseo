import { list, obj, type Obj } from "@/platform/json";
import { dollarsToMicroUsd } from "@/platform/money";

export const TASK_READY = 20000;
export const TASK_CREATED = 20100;
export const NO_RESULTS = 40102;
export const QUEUE_TIMEOUT = "timeout";
export const PROVIDER_DOWN = "provider down";
const STILL_QUEUED = new Set([40601, 40602]);
const TASKS_PER_POST = 100;
const GETS_IN_PARALLEL = 10;
const LIVE_IN_PARALLEL = 10;
const TASKS_PER_HELD_POST = 10;
const HELD_POSTS_IN_PARALLEL = 8;

export type QueueEndpoints = { post: string; get: string };

export type QueueResponse = { ok: boolean; corpo: unknown; costMicroUsd: number };

export type QueueDeps = {
  post: (endpoint: string, tasks: unknown[]) => Promise<QueueResponse>;
  get: (endpoint: string) => Promise<QueueResponse>;
  now: () => number;
  wait: (ms: number) => Promise<void>;
};

export type QueueTiming = { timeoutMs: number; intervalMs: number };

export type QueuedTask = { ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null };

export type TaskArrived = (index: number, result: QueuedTask) => void;

export async function inBatches<T, R>(items: readonly T[], limit: number, task: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const output = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next;
      next += 1;
      output[i] = await task(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker));
  return output;
}

export function firstTaskStatus(body: unknown): number | null {
  const code = obj(list(obj(body).tasks)[0]).status_code;
  return typeof code === "number" ? code : null;
}

export function taskFailed(body: unknown): boolean {
  const status = firstTaskStatus(body);
  return status !== null && status !== TASK_READY && status !== NO_RESULTS;
}

function taskCost(task: Obj): number {
  return typeof task.cost === "number" && Number.isFinite(task.cost) ? dollarsToMicroUsd(task.cost) : 0;
}

type Pending = { index: number; id: string };

async function postAll(endpoint: string, bodies: readonly unknown[], deps: QueueDeps, results: QueuedTask[]): Promise<Pending[]> {
  const pending: Pending[] = [];
  for (let start = 0; start < bodies.length; start += TASKS_PER_POST) {
    const chunk = bodies.slice(start, start + TASKS_PER_POST);
    let response: QueueResponse;
    try {
      response = await deps.post(endpoint, [...chunk]);
    } catch {
      response = { ok: false, corpo: null, costMicroUsd: 0 };
    }
    const tasks = list(obj(response.corpo).tasks).map(obj);
    chunk.forEach((_, offset) => {
      const index = start + offset;
      const task = tasks[offset] ?? {};
      const cost = taskCost(task);
      if (response.ok && task.status_code === TASK_CREATED && typeof task.id === "string") {
        results[index] = { ok: false, corpo: null, costMicroUsd: cost, erro: QUEUE_TIMEOUT };
        pending.push({ index, id: task.id });
        return;
      }
      const code = typeof task.status_code === "number" ? task.status_code : null;
      results[index] = { ok: false, corpo: null, costMicroUsd: cost, erro: code === null ? "post failed" : `task ${code}` };
    });
  }
  return pending;
}

export async function runQueuedTasks(endpoints: QueueEndpoints, bodies: readonly unknown[], deps: QueueDeps, timing: QueueTiming, arrived?: TaskArrived): Promise<QueuedTask[]> {
  const results = new Array<QueuedTask>(bodies.length);
  if (!bodies.length) return results;
  const deadline = deps.now() + timing.timeoutMs;
  let pending = await postAll(endpoints.post, bodies, deps, results);
  while (pending.length && deps.now() + timing.intervalMs <= deadline) {
    await deps.wait(timing.intervalMs);
    const still = await inBatches(pending, GETS_IN_PARALLEL, async (p): Promise<Pending | null> => {
      let response: QueueResponse;
      try {
        response = await deps.get(`${endpoints.get}${encodeURIComponent(p.id)}`);
      } catch {
        return p;
      }
      const status = firstTaskStatus(response.corpo);
      if (!response.ok && status === null) return p;
      if (status !== null && STILL_QUEUED.has(status)) return p;
      const done = response.ok && (status === TASK_READY || status === NO_RESULTS);
      results[p.index] = { ...results[p.index], ok: done, corpo: response.corpo, erro: done ? null : `task ${status ?? "unknown"}` };
      arrived?.(p.index, results[p.index]);
      return null;
    });
    pending = still.filter((p): p is Pending => p !== null);
  }
  return results;
}

function heldTask(task: Obj | undefined): QueuedTask {
  const status = typeof task?.status_code === "number" ? task.status_code : null;
  const done = status === TASK_READY || status === NO_RESULTS;
  const failure = status === null ? "post failed" : STILL_QUEUED.has(status) ? QUEUE_TIMEOUT : `task ${status}`;
  return { ok: done, corpo: task ? { status_code: TASK_READY, tasks: [task] } : null, costMicroUsd: 0, erro: done ? null : failure };
}

export async function runHeldTasks(bodies: readonly unknown[], post: (tasks: unknown[]) => Promise<{ ok: boolean; corpo: unknown }>, arrived?: TaskArrived): Promise<QueuedTask[]> {
  const chunks = Array.from({ length: Math.ceil(bodies.length / TASKS_PER_HELD_POST) }, (_, index) => bodies.slice(index * TASKS_PER_HELD_POST, (index + 1) * TASKS_PER_HELD_POST));
  const answers = await inBatches(chunks, HELD_POSTS_IN_PARALLEL, async (chunk, position) => {
    const response = await post(chunk).catch(() => null);
    const tasks = response?.ok ? list(obj(response.corpo).tasks).map(obj) : [];
    const results = chunk.map((_, index) => heldTask(tasks[index]));
    results.forEach((result, index) => arrived?.(position * TASKS_PER_HELD_POST + index, result));
    return results;
  });
  return answers.flat();
}

export type LiveCall = (endpoint: string, tasks: unknown[]) => Promise<QueuedTask>;

export async function runLiveTasks(endpoint: string, bodies: readonly unknown[], call: LiveCall, arrived?: TaskArrived): Promise<QueuedTask[]> {
  let failuresInARow = 0;
  const attempt = async (body: unknown, index: number): Promise<QueuedTask> => {
    if (failuresInARow >= LIVE_IN_PARALLEL) return { ok: false, corpo: null, costMicroUsd: 0, erro: PROVIDER_DOWN };
    const answer = await liveTask(endpoint, body, call);
    failuresInARow = answer.ok ? 0 : failuresInARow + 1;
    arrived?.(index, answer);
    return answer;
  };
  return inBatches(bodies, LIVE_IN_PARALLEL, attempt);
}

async function liveTask(endpoint: string, body: unknown, call: LiveCall): Promise<QueuedTask> {
  let response: QueuedTask;
  try {
    response = await call(endpoint, [body]);
  } catch {
    return { ok: false, corpo: null, costMicroUsd: 0, erro: "live failed" };
  }
  const status = firstTaskStatus(response.corpo);
  const done = response.ok && (status === TASK_READY || status === NO_RESULTS);
  return { ok: done, corpo: response.corpo, costMicroUsd: response.costMicroUsd, erro: done ? null : (response.erro ?? `task ${status ?? "unknown"}`) };
}
