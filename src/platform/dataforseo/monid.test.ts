import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

import { microUsd } from "@/features/gbp/money";
import { placesFromMapsSearch } from "@/features/competitors/maps-search";
import { mapItems, pointTask } from "@/features/grid/scan";
import { chooseLocation, taskResult } from "@/features/keywords/dataforseo";
import { readGoogleAdsResult } from "@/features/keywords/google-ads";
import directMaps from "@/features/engines/fixtures/maps.json";
import directReviews from "@/features/engines/fixtures/reviews.json";

import { callDataForSeo, dataForSeoCredentials, type DataForSeoCall } from "./client";
import { firstTaskStatus, runLiveTasks } from "./queue";
import mapsRun from "./fixtures/monid-maps-run.json";
import locationsFileRun from "./fixtures/monid-locations-file-run.json";
import validationError from "./fixtures/monid-validation-error.json";
import runNotFound from "./fixtures/monid-run-not-found.json";

const KEY = "monid_live_test_key_that_must_not_leak";
const ACCESS = { via: "monid", apiKey: KEY } as const;

type Sent = { url: string; method: string; authorization: string | null; body: unknown };

function monid(...replies: Array<{ status: number; body: unknown }>) {
  const sent: Sent[] = [];
  const fetcher = (async (input, init) => {
    const request = {
      url: String(input),
      method: init?.method ?? "GET",
      authorization: new Headers(init?.headers).get("authorization"),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    };
    sent.push(request);
    const reply = replies.shift();
    if (!reply) throw new Error(`unexpected request ${request.url}`);
    return new Response(JSON.stringify(reply.body), { status: reply.status });
  }) as typeof fetch;
  return { sent, fetch: fetcher };
}

const noWait = async () => undefined;

const call = (endpoint: string, body: unknown, metodo?: "GET"): DataForSeoCall => ({ endpoint, body, quotedCostMicroUsd: microUsd(0), ...(metodo ? { metodo } : {}) });

const completed = (output: unknown, cost = 0.002) => ({ runId: "01RUN", status: "COMPLETED", output, providerResponse: { httpStatus: 200 }, price: { type: "PER_CALL", amount: { value: cost, currency: "USD" } }, cost: { value: cost, currency: "USD" } });

describe("DataForSEO through Monid", () => {
  it("picks Monid when its key is set and keeps the DataForSEO login as the fallback", () => {
    const names = ["MONID_API_KEY", "DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD"] as const;
    const saved = names.map((name) => process.env[name]);
    const read = (values: Partial<Record<(typeof names)[number], string>>) => {
      for (const name of names) {
        if (values[name] === undefined) delete process.env[name];
        else process.env[name] = values[name];
      }
      return dataForSeoCredentials();
    };
    try {
      assert.deepEqual(read({ MONID_API_KEY: ` ${KEY} `, DATAFORSEO_LOGIN: "login", DATAFORSEO_PASSWORD: "password" }), ACCESS);
      assert.deepEqual(read({ MONID_API_KEY: " ", DATAFORSEO_LOGIN: "login", DATAFORSEO_PASSWORD: "password" }), { via: "dataforseo", login: "login", password: "password" });
      assert.equal(read({ DATAFORSEO_LOGIN: "login" }), null);
      assert.equal(read({}), null);
    } finally {
      names.forEach((name, i) => (saved[i] === undefined ? delete process.env[name] : (process.env[name] = saved[i])));
    }
  });

  it("sends a grid point as one Monid run and hands the recorded answer to the grid parser", async () => {
    const server = monid({ status: 200, body: mapsRun });
    const task = pointTask("dentist", { latitude: 40.758, longitude: -73.9855 }, "en");
    const r = await callDataForSeo(call("serp/google/maps/live/advanced", [task]), { fetch: server.fetch, access: ACCESS });
    assert.deepEqual(server.sent, [
      { url: "https://api.monid.ai/v1/run", method: "POST", authorization: `Bearer ${KEY}`, body: { provider: "dataforseo", endpoint: "/serp/google-maps", input: { body: task } } },
    ]);
    assert.equal(r.registro.ok, true);
    assert.equal(r.registro.costMicroUsd, 2000);
    assert.equal(r.registro.taskId, mapsRun.runId);
    assert.deepEqual(
      mapItems(r.body, 20).map((item) => [item.rank, item.nome]),
      [
        [1, "New York Midtown Dental PC"],
        [2, mapsRun.output[0].items[1].title],
        [3, mapsRun.output[0].items[2].title],
      ],
    );
    assert.equal(JSON.stringify(r).includes(KEY), false);
  });

  it("reads the same places from a Monid run as from the DataForSEO response it wraps", async () => {
    const server = monid({ status: 200, body: completed(directMaps.tasks[0].result) });
    const r = await callDataForSeo(call("serp/google/maps/live/advanced", [{ keyword: "pet shop" }]), { fetch: server.fetch, access: ACCESS });
    assert.deepEqual(placesFromMapsSearch(r.body), placesFromMapsSearch(directMaps));
    assert.ok(placesFromMapsSearch(r.body).length > 0);
  });

  it("serves the Maps and organic task queue live, since Monid has no task queue", async () => {
    const server = monid({ status: 200, body: mapsRun });
    const [point] = await runLiveTasks("serp/google/maps/task_post", [{ keyword: "dentist" }], async (endpoint, tasks) => {
      const r = await callDataForSeo(call(endpoint, tasks), { fetch: server.fetch, access: ACCESS });
      return { ok: r.registro.ok, corpo: r.body, costMicroUsd: r.registro.costMicroUsd, erro: r.registro.error };
    });
    assert.equal((server.sent[0].body as { endpoint: string }).endpoint, "/serp/google-maps");
    assert.equal(point.ok, true);
    assert.equal(mapItems(point.corpo, 20).length, 3);
  });

  it("posts a reviews task as a run, polls it by run id, and drops the DataForSEO queue priority", async () => {
    const server = monid(
      { status: 202, body: { runId: "01REVIEWS", status: "READY", price: { type: "PER_CALL", amount: { value: 0.0015, currency: "USD" } } } },
      { status: 200, body: { runId: "01REVIEWS", status: "RUNNING" } },
      { status: 200, body: { ...completed(directReviews.tasks[0].result, 0.0015), runId: "01REVIEWS" } },
    );
    const posted = await callDataForSeo(call("business_data/google/reviews/task_post", [{ place_id: "ChIJ1", depth: 10, sort_by: "newest", priority: 2 }]), { fetch: server.fetch, access: ACCESS });
    assert.deepEqual((server.sent[0].body as { input: unknown }).input, { body: { place_id: "ChIJ1", depth: 10, sort_by: "newest" } });
    assert.equal(posted.registro.ok, true);
    assert.equal(firstTaskStatus(posted.body), 20100);
    assert.equal(posted.registro.taskId, "01REVIEWS");
    assert.equal(posted.registro.costMicroUsd, 1500);

    const waiting = await callDataForSeo(call("business_data/google/reviews/task_get/01REVIEWS", null, "GET"), { fetch: server.fetch, access: ACCESS });
    assert.equal(server.sent[1].url, "https://api.monid.ai/v1/runs/01REVIEWS");
    assert.equal(waiting.registro.ok, true);
    assert.equal(firstTaskStatus(waiting.body), 40602);

    const done = await callDataForSeo(call("business_data/google/reviews/task_get/01REVIEWS", null, "GET"), { fetch: server.fetch, access: ACCESS });
    assert.equal(firstTaskStatus(done.body), 20000);
    assert.equal(done.registro.costMicroUsd, 0);
    assert.deepEqual((done.body as { tasks: { result: unknown }[] }).tasks[0].result, directReviews.tasks[0].result);
  });

  it("waits for a live run that Monid answers later", async () => {
    const server = monid(
      { status: 202, body: { runId: "01LATE", status: "READY", price: { type: "PER_CALL", amount: { value: 0.002, currency: "USD" } } } },
      { status: 200, body: { runId: "01LATE", status: "RUNNING" } },
      { status: 200, body: { ...mapsRun, runId: "01LATE" } },
    );
    const r = await callDataForSeo(call("serp/google/maps/live/advanced", [{ keyword: "dentist" }]), { fetch: server.fetch, access: ACCESS, wait: noWait });
    assert.deepEqual(server.sent.map((s) => s.url), ["https://api.monid.ai/v1/run", "https://api.monid.ai/v1/runs/01LATE", "https://api.monid.ai/v1/runs/01LATE"]);
    assert.equal(r.registro.ok, true);
    assert.equal(r.registro.costMicroUsd, 2000);
    assert.equal(mapItems(r.body, 20).length, 3);
  });

  it("fails a live read that Monid never finishes instead of reading it as empty", async () => {
    const running = { status: 200, body: { runId: "01STUCK", status: "RUNNING" } };
    const server = monid({ status: 202, body: { runId: "01STUCK", status: "READY" } }, ...Array.from({ length: 60 }, () => running));
    const r = await callDataForSeo(call("business_data/google/my_business_info/live", [{ keyword: "cid:1" }]), { fetch: server.fetch, access: ACCESS, wait: noWait });
    assert.equal(server.sent.length, 61);
    assert.equal(r.registro.ok, false);
    assert.match(r.registro.error ?? "", /RUNNING/);
  });

  it("downloads the Google Ads location list that Monid returns as a file, without sending the key there", async () => {
    const list = [
      { location_code: 2076, location_name: "Brazil", location_type: "Country", country_iso_code: "BR" },
      { location_code: 1031634, location_name: "Foz do Iguacu,State of Parana,Brazil", location_type: "City", country_iso_code: "BR" },
    ];
    const server = monid({ status: 200, body: locationsFileRun }, { status: 200, body: list });
    const r = await callDataForSeo(call("keywords_data/google_ads/locations/br", null, "GET"), { fetch: server.fetch, access: ACCESS });
    assert.deepEqual(server.sent[0].body, { provider: "dataforseo", endpoint: "/keywords/google-ads-locations", input: { queryParams: { country: "br" } } });
    assert.deepEqual(server.sent[1], { url: locationsFileRun.output.data.download_link, method: "GET", authorization: null, body: null });
    const locations = taskResult({ ok: r.registro.ok, corpo: r.body, erro: r.registro.error });
    assert.deepEqual(chooseLocation(locations, "Foz do Iguaçu", "BR"), { codigo: 1031634, nivel: "cidade" });
    assert.equal(r.registro.costMicroUsd, 0);
  });

  it("gives the keyword parser the search volumes of a Monid run", async () => {
    const months = Array.from({ length: 12 }, (_, i) => ({ year: 2026, month: 12 - i, search_volume: 40 }));
    const rows = [{ keyword: "dentist near me", location_code: 2840, language_code: "en", competition: "LOW", search_volume: 40, cpc: 2.5, monthly_searches: months }];
    const server = monid({ status: 200, body: completed(rows, 0.09) });
    const r = await callDataForSeo(call("keywords_data/google_ads/search_volume/live", [{ keywords: ["dentist near me"], location_code: 2840, language_code: "en" }]), { fetch: server.fetch, access: ACCESS });
    assert.equal(r.registro.costMicroUsd, 90_000);
    assert.deepEqual(
      readGoogleAdsResult(taskResult({ ok: r.registro.ok, corpo: r.body, erro: r.registro.error })).map((metric) => [metric.keyword, metric.volume, metric.cpc]),
      [["dentist near me", { tipo: "numero", valor: 40 }, 2.5]],
    );
  });

  it("reports an empty Monid answer as DataForSEO's no-results task, which a live read accepts", async () => {
    const server = monid({ status: 200, body: completed([], 0) });
    const r = await callDataForSeo(call("serp/google/organic/live/advanced", [{ keyword: "nothing" }]), { fetch: server.fetch, access: ACCESS });
    assert.equal(r.registro.ok, true);
    assert.equal(firstTaskStatus(r.body), 40102);
    assert.equal(r.registro.costMicroUsd, 0);
  });

  it("fails without cost when the wallet is empty, a spending cap blocks the run, the input is refused or the provider errs", async () => {
    const cases = [
      { reply: { status: 402, body: { code: 402, errorCode: "WALLET_INSUFFICIENT_FUNDS", message: "Insufficient wallet balance" } }, error: /WALLET_INSUFFICIENT_FUNDS/, http: 402 },
      { reply: { status: 503, body: { code: 503, errorCode: "WALLET_NOT_ACTIVE", message: "Wallet is not active" } }, error: /WALLET_NOT_ACTIVE/, http: 503 },
      { reply: { status: 200, body: { runId: "01CAP", status: "BLOCKED", reason: "Workspace budget reached", controls: [] } }, error: /BLOCKED: Workspace budget reached/, http: 200 },
      { reply: { status: 400, body: validationError }, error: /VALIDATION_FAILED/, http: 400 },
      { reply: { status: 500, body: { ...completed(null, 0), providerResponse: { httpStatus: 500, error: { message: "Internal Error" } } } }, error: /DataForSEO 500/, http: 500 },
    ];
    for (const { reply, error, http } of cases) {
      const server = monid(reply);
      const r = await callDataForSeo(call("business_data/google/my_business_info/live", [{ keyword: "cid:1" }]), { fetch: server.fetch, access: ACCESS });
      assert.equal(r.registro.ok, false, String(error));
      assert.equal(r.registro.costMicroUsd, 0);
      assert.equal(r.registro.statusHttp, http);
      assert.match(r.registro.error ?? "", error);
    }
  });

  it("fails a task read for a run Monid does not know", async () => {
    const server = monid({ status: 404, body: runNotFound });
    const r = await callDataForSeo(call("business_data/google/my_business_updates/task_get/doesnotexist", null, "GET"), { fetch: server.fetch, access: ACCESS });
    assert.equal(r.registro.ok, false);
    assert.match(r.registro.error ?? "", /NOT_FOUND/);
  });

  it("has a Monid route for every DataForSEO endpoint the app calls", async () => {
    const root = path.join(process.cwd(), "src");
    const files = (function walk(dir: string): string[] {
      return readdirSync(dir).flatMap((name) => {
        const full = path.join(dir, name);
        if (statSync(full).isDirectory()) return name === "generated" ? [] : walk(full);
        return /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
      });
    })(root);
    const pattern = /["`]((?:serp|business_data|dataforseo_labs|keywords_data|backlinks|on_page|ai_optimization|domain_analytics|content_analysis|merchant|app_data)\/[a-z_/]+(?:\$\{[^}]+\})?)/g;
    const endpoints = new Set(files.flatMap((file) => [...readFileSync(file, "utf8").matchAll(pattern)].map((m) => m[1].replace(/\$\{[^}]+\}/, "br"))));
    assert.ok(endpoints.size >= 20, `found ${endpoints.size}`);
    for (const endpoint of endpoints) {
      const get = endpoint.endsWith("/task_get/") || endpoint.endsWith("/task_get/advanced/") || endpoint.includes("/locations/");
      const server = monid({ status: 200, body: completed([{ items: [] }]) });
      const target = get && endpoint.includes("/task_get/") ? `${endpoint}01RUN` : endpoint;
      const r = await callDataForSeo(call(target, get ? null : [{ keyword: "x" }], get ? "GET" : undefined), { fetch: server.fetch, access: ACCESS });
      assert.equal(r.registro.ok, true, `${endpoint}: ${r.registro.error}`);
      assert.match(server.sent[0].url, /^https:\/\/api\.monid\.ai\/v1\/(run|runs\/01RUN)$/, endpoint);
    }
  });
});
