import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { inBatches, runHeldTasks, runLiveTasks, runQueuedTasks, type QueueDeps, type QueueResponse, type QueuedTask } from "./queue";

const ENDPOINTS = { post: "serp/google/maps/task_post", get: "serp/google/maps/task_get/advanced/" };
const TIMING = { timeoutMs: 60_000, intervalMs: 10_000 };

const created = (id: string) => ({ id, status_code: 20100, cost: 0.0006 });
const taskBody = (status: number, result: unknown = null) => ({ status_code: 20000, tasks: [{ status_code: status, result }] });

function fakeDeps(options: { post?: (tasks: unknown[]) => QueueResponse; get: (id: string, round: number) => QueueResponse }) {
  let clock = 0;
  const posts: unknown[][] = [];
  const gets: string[] = [];
  const rounds = new Map<string, number>();
  const deps: QueueDeps = {
    async post(endpoint, tasks) {
      assert.equal(endpoint, ENDPOINTS.post);
      posts.push(tasks);
      if (options.post) return options.post(tasks);
      return { ok: true, corpo: { status_code: 20000, tasks: tasks.map((_, i) => created(`id-${posts.length}-${i}`)) }, costMicroUsd: 600 * tasks.length };
    },
    async get(endpoint) {
      assert.ok(endpoint.startsWith(ENDPOINTS.get));
      const id = decodeURIComponent(endpoint.slice(ENDPOINTS.get.length));
      gets.push(id);
      const round = (rounds.get(id) ?? 0) + 1;
      rounds.set(id, round);
      return options.get(id, round);
    },
    now: () => clock,
    async wait(ms) {
      clock += ms;
    },
  };
  return { deps, posts, gets };
}

describe("DataForSEO standard queue", () => {
  it("posts every task, waits while they are queued and returns each result in order with its cost", async () => {
    const { deps, posts } = fakeDeps({ get: (id, round) => ({ ok: true, corpo: round < 2 ? taskBody(40602) : taskBody(20000, [{ items: [id] }]), costMicroUsd: 0 }) });
    const results = await runQueuedTasks(ENDPOINTS, [{ keyword: "a" }, { keyword: "b" }], deps, TIMING);
    assert.equal(posts.length, 1);
    assert.deepEqual(
      results.map((r) => [r.ok, r.costMicroUsd, r.erro]),
      [
        [true, 600, null],
        [true, 600, null],
      ],
    );
    assert.deepEqual((results[1].corpo as { tasks: Array<{ result: Array<{ items: string[] }> }> }).tasks[0].result[0].items, ["id-1-1"]);
  });

  it("sends at most 100 tasks per post", async () => {
    const { deps, posts } = fakeDeps({ get: () => ({ ok: true, corpo: taskBody(20000, [{ items: [] }]), costMicroUsd: 0 }) });
    const results = await runQueuedTasks(ENDPOINTS, Array.from({ length: 225 }, (_, i) => ({ keyword: `k${i}` })), deps, TIMING);
    assert.deepEqual(
      posts.map((p) => p.length),
      [100, 100, 25],
    );
    assert.ok(results.every((r) => r.ok));
  });

  it("a task without results (40102) is finished, a task error is a failure", async () => {
    const { deps } = fakeDeps({ get: (id) => ({ ok: true, corpo: taskBody(id.endsWith("-0") ? 40102 : 40501), costMicroUsd: 0 }) });
    const results = await runQueuedTasks(ENDPOINTS, [{}, {}], deps, TIMING);
    assert.deepEqual(
      results.map((r) => [r.ok, r.erro]),
      [
        [true, null],
        [false, "task 40501"],
      ],
    );
  });

  it("a task the post refused is never polled", async () => {
    const { deps, gets } = fakeDeps({
      post: () => ({ ok: true, corpo: { status_code: 20000, tasks: [created("good"), { status_code: 40501, cost: 0 }] }, costMicroUsd: 600 }),
      get: () => ({ ok: true, corpo: taskBody(20000, [{ items: [] }]), costMicroUsd: 0 }),
    });
    const results = await runQueuedTasks(ENDPOINTS, [{}, {}], deps, TIMING);
    assert.deepEqual(gets, ["good"]);
    assert.deepEqual(
      results.map((r) => [r.ok, r.erro]),
      [
        [true, null],
        [false, "task 40501"],
      ],
    );
  });

  it("a network error while polling keeps waiting, and the deadline turns what is left into a timeout", async () => {
    const { deps, gets } = fakeDeps({ get: () => ({ ok: false, corpo: null, costMicroUsd: 0 }) });
    const results = await runQueuedTasks(ENDPOINTS, [{}], deps, TIMING);
    assert.equal(gets.length, 6);
    assert.deepEqual(results[0], { ok: false, corpo: null, costMicroUsd: 600, erro: "timeout" });
  });

  it("a failed post fails every task in it without polling", async () => {
    const { deps, gets } = fakeDeps({ post: () => ({ ok: false, corpo: null, costMicroUsd: 0 }), get: () => ({ ok: true, corpo: null, costMicroUsd: 0 }) });
    const results = await runQueuedTasks(ENDPOINTS, [{}, {}], deps, TIMING);
    assert.equal(gets.length, 0);
    assert.ok(results.every((r) => !r.ok && r.erro === "post failed"));
  });

  it("inBatches keeps the order and does not exceed the limit", async () => {
    let activeItems = 0;
    let maximum = 0;
    const r = await inBatches([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
      activeItems += 1;
      maximum = Math.max(maximum, activeItems);
      await new Promise((ok) => setTimeout(ok, 1));
      activeItems -= 1;
      return n * 2;
    });
    assert.deepEqual(r, [2, 4, 6, 8, 10, 12, 14]);
    assert.ok(maximum <= 3);
  });
});

describe("tasks tell when their answer arrives", () => {
  const ready = taskBody(20000, [{ items: [] }]);

  function listener() {
    const heard: Array<[number, boolean]> = [];
    return { heard, arrived: (index: number, result: QueuedTask) => heard.push([index, result.ok]) };
  }

  it("in the queue, in the order of the answers and never for a task that timed out", async () => {
    const { heard, arrived } = listener();
    const { deps } = fakeDeps({ get: (id, round) => ({ ok: true, corpo: id === "id-1-1" || (id === "id-1-0" && round > 1) ? ready : taskBody(40602), costMicroUsd: 0 }) });
    await runQueuedTasks(ENDPOINTS, [{}, {}, {}], deps, TIMING, arrived);
    assert.deepEqual(heard, [[1, true], [0, true]]);
  });

  it("in a queue that the server holds, with the place of the task in the whole list", async () => {
    const { heard, arrived } = listener();
    await runHeldTasks(Array.from({ length: 12 }, () => ({})), async (tasks) => ({ ok: true, corpo: { tasks: tasks.map(() => ({ status_code: 20000 })) } }), arrived);
    assert.deepEqual(heard.map(([index]) => index).sort((a, b) => a - b), Array.from({ length: 12 }, (_, index) => index));
  });

  it("live, also when a call fails", async () => {
    const { heard, arrived } = listener();
    await runLiveTasks("live", [0, 1], async (_, tasks) => ({ ok: tasks[0] === 0, corpo: tasks[0] === 0 ? ready : null, costMicroUsd: 0, erro: null }), arrived);
    assert.deepEqual(heard.sort(), [[0, true], [1, false]]);
  });
});

describe("DataForSEO live tasks", () => {
  const LIVE = "serp/google/maps/live/advanced";

  it("sends one task per call to the live endpoint and returns each result in order with its cost", async () => {
    const calls: Array<{ endpoint: string; tasks: unknown[] }> = [];
    let running = 0;
    let peak = 0;
    const bodies = Array.from({ length: 25 }, (_, i) => ({ keyword: `k${i}`, depth: 100 }));
    const results = await runLiveTasks(LIVE, bodies, async (endpoint, tasks): Promise<QueuedTask> => {
      calls.push({ endpoint, tasks });
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running -= 1;
      return { ok: true, corpo: taskBody(20000, [{ items: [tasks[0]] }]), costMicroUsd: 2000, erro: null };
    });
    assert.equal(calls.length, 25);
    assert.ok(calls.every((call) => call.endpoint === LIVE && call.tasks.length === 1));
    assert.deepEqual(calls.map((call) => call.tasks[0]).sort((a, b) => bodies.indexOf(a as (typeof bodies)[number]) - bodies.indexOf(b as (typeof bodies)[number])), bodies);
    assert.ok(peak > 1 && peak <= 10, `peak ${peak}`);
    assert.deepEqual(
      results.map((r) => [r.ok, r.costMicroUsd, r.erro]),
      bodies.map(() => [true, 2000, null]),
    );
    results.forEach((r, i) => assert.deepEqual(r.corpo, taskBody(20000, [{ items: [bodies[i]] }])));
  });

  it("a point without results is done; a failed, thrown or refused call is a failed point", async () => {
    const answers: Array<() => Promise<QueuedTask>> = [
      async () => ({ ok: true, corpo: taskBody(40102), costMicroUsd: 2000, erro: null }),
      async () => ({ ok: true, corpo: taskBody(50000), costMicroUsd: 0, erro: null }),
      async () => ({ ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" }),
      async () => {
        throw new Error("network");
      },
    ];
    const results = await runLiveTasks(LIVE, [0, 1, 2, 3], (_, tasks) => answers[tasks[0] as number]());
    assert.deepEqual(
      results.map((r) => [r.ok, r.costMicroUsd, r.erro]),
      [
        [true, 2000, null],
        [false, 0, "task 50000"],
        [false, 0, "HTTP 500"],
        [false, 0, "live failed"],
      ],
    );
    assert.deepEqual(await runLiveTasks(LIVE, [], () => Promise.reject(new Error("never"))), []);
  });

  it("stops asking a provider that failed a whole batch and never answered in between", async () => {
    let calls = 0;
    const down = await runLiveTasks(LIVE, Array.from({ length: 49 }, (_, i) => i), async () => {
      calls += 1;
      throw new DOMException("The operation timed out", "TimeoutError");
    });
    assert.equal(calls, 10);
    assert.equal(down.length, 49);
    assert.ok(down.every((result) => !result.ok && result.costMicroUsd === 0));

    calls = 0;
    await runLiveTasks(LIVE, Array.from({ length: 49 }, (_, i) => i), async (_, tasks): Promise<QueuedTask> => {
      calls += 1;
      const answered = (tasks[0] as number) % 5 === 0;
      return { ok: answered, corpo: answered ? taskBody(20000, []) : null, costMicroUsd: 0, erro: answered ? null : "HTTP 500" };
    });
    assert.equal(calls, 49);
  });
});

describe("DataForSEO tasks that openmapseo.com waits for", () => {
  const bodies = Array.from({ length: 25 }, (_, index) => ({ keyword: `k${index}` }));
  const answered = (tasks: unknown[]) => ({ ok: true, corpo: { status_code: 20000, tasks: tasks.map((task) => ({ status_code: 20000, result: [task] })) } });

  it("sends ten at a time, and returns each result in the order of the points", async () => {
    const posts: unknown[][] = [];
    const results = await runHeldTasks(bodies, async (tasks) => {
      posts.push(tasks);
      await new Promise((resolve) => setTimeout(resolve, 30 - posts.length * 10));
      return answered(tasks);
    });
    assert.deepEqual(posts.map((tasks) => tasks.length), [10, 10, 5]);
    assert.deepEqual(results.map(({ ok, corpo: answer }) => [ok, (answer as { tasks: Array<{ result: unknown[] }> }).tasks[0]!.result[0]]), bodies.map((body) => [true, body]));
  });

  it("tells a place with no results from a task that failed, one that took too long and a call that was lost", async () => {
    const statuses = [40102, 40501, 40602];
    const some = await runHeldTasks([0, 1, 2], async () => ({ ok: true, corpo: { status_code: 20000, tasks: statuses.map((status_code) => ({ status_code })) } }));
    assert.deepEqual(some.map(({ ok, erro: error }) => [ok, error]), [[true, null], [false, "task 40501"], [false, "timeout"]]);
    const lost = await runHeldTasks([0, 1], () => Promise.reject(new Error("network")));
    assert.deepEqual(lost.map(({ ok, corpo: answer, erro: error }) => [ok, answer, error]), [[false, null, "post failed"], [false, null, "post failed"]]);
    assert.deepEqual(await runHeldTasks([], () => Promise.reject(new Error("never"))), []);
  });
});
