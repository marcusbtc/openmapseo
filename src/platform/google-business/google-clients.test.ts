import assert from "node:assert/strict";
import { beforeEach, describe, it, mock } from "node:test";

import { GoogleListingError, INFO, listingClient, READ_LISTING } from "./listing-api";
import { LocalPostsError, localPostsClient, V4 } from "./local-posts-api";
import { BUSINESS_INFO_V1, LocationFieldsError, locationFieldsClient, searchCategories } from "./location-fields-api";
import { listProfilePhotos } from "./media";
import { METRICAS, PERF, performanceClient, PerformanceError } from "./performance-api";
import { reviewsClient } from "./replies-api";
import { SC, searchConsoleClient, SearchConsoleError } from "./search-console-api";

const TOKEN = "ya29.token-that-is-not-real";
const LOCATION = "accounts/111/locations/222";

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
type Answer = (signal: AbortSignal) => Promise<Response>;
type Request = { method: string; url: string; body: unknown };
type Code = "token" | "permissao" | "api_desligada" | "limite" | "recusado" | "nao_encontrado" | "indisponivel";
type Refusal = { when: string; status: number; body: string | null; code: Code; searchConsole?: "escopo"; text?: string; textWithReasons?: string };

type Call = {
  does: string;
  run: (fetch: Fetch) => Promise<unknown>;
  answers?: (tested: Answer) => Answer[];
  sends: Request[];
  answer: unknown;
  gives: unknown;
  givesWithoutBody: unknown;
};

type Client = { name: string; timeoutMs: number; calls: Call[]; failure: (refusal: Pick<Refusal, "code" | "searchConsole" | "text" | "textWithReasons">) => Error; whenCut?: "empty" };

const deadlines = new Map<AbortSignal, { ms: number; pass: () => void }>();

mock.method(AbortSignal, "timeout", (ms: number) => {
  const controller = new AbortController();
  deadlines.set(controller.signal, { ms, pass: () => controller.abort(new DOMException("The operation was aborted due to timeout", "TimeoutError")) });
  return controller.signal;
});

beforeEach(() => deadlines.clear());

const answer = (status: number, body: string | null): Answer => async () => new Response(body, { status });
const good = (body: unknown): Answer => answer(200, JSON.stringify(body));
const unreachable: Answer = () => Promise.reject(new TypeError(`fetch failed with ${TOKEN}`));
const late: Answer = (signal) =>
  new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
    deadlines.get(signal)?.pass();
  });
const CONNECTION_LOST = new TypeError("terminated");
const cut = (status: number): Answer => async () => new Response(new ReadableStream({ pull: (stream) => stream.error(CONNECTION_LOST) }), { status });

function fakeGoogle(answers: Answer[]) {
  const requests: Array<Request & { headers: unknown; timeoutMs: number | undefined; rest: unknown }> = [];
  const fetch: Fetch = (url, init) => {
    const { method, headers, body, signal, ...rest } = init;
    requests.push({ method: String(method), url, body: body === undefined ? null : JSON.parse(String(body)), headers, timeoutMs: deadlines.get(signal!)?.ms, rest });
    const next = answers.shift();
    assert.ok(next, `unexpected request to ${url}`);
    return next(signal!);
  };
  return { fetch, requests };
}

async function expectOutcome(run: Promise<unknown>, expected: unknown, message: string): Promise<void> {
  const outcome = await run.then((value) => ({ value }), (error: unknown) => ({ error }));
  assert.deepEqual(outcome, expected instanceof Error ? { error: expected } : { value: expected }, message);
}

const answersOf = (call: Call, tested: Answer): Answer[] => call.answers?.(tested) ?? [tested];

const POST = `${LOCATION}/localPosts/p1`;
const post = { name: POST, summary: "Open on Sunday", state: "LIVE" };
const readPost = { name: POST, tipo: "STANDARD", editavel: true, estado: "LIVE", criadaEm: null, link: null, texto: "Open on Sunday", cta: null, ctaUrl: null, imagem: null };
const draft = { texto: "Open on Sunday", cta: null, ctaUrl: null, imagem: null };
const NO_POST = new LocalPostsError("indisponivel", "response without a post");
const posts = (fetch: Fetch) => localPostsClient({ token: TOKEN, local: LOCATION, language: "en", fetch });

const localPosts: Client = {
  name: "posts",
  timeoutMs: 15_000,
  failure: ({ code, text, textWithReasons }) => new LocalPostsError(code, textWithReasons ?? text ?? null),
  calls: [
    {
      does: "list",
      run: (fetch) => posts(fetch).list(),
      sends: [{ method: "GET", url: `${V4}/${LOCATION}/localPosts?pageSize=20`, body: null }],
      answer: { localPosts: [post, { summary: "a post without a name" }] },
      gives: [readPost],
      givesWithoutBody: [],
    },
    {
      does: "create",
      run: (fetch) => posts(fetch).create(draft),
      sends: [{ method: "POST", url: `${V4}/${LOCATION}/localPosts`, body: { languageCode: "en", topicType: "STANDARD", summary: "Open on Sunday" } }],
      answer: post,
      gives: readPost,
      givesWithoutBody: NO_POST,
    },
    {
      does: "edit",
      run: (fetch) => posts(fetch).edit(POST, { ...draft, texto: "Open on Monday" }),
      answers: (tested) => [good(post), tested],
      sends: [
        { method: "GET", url: `${V4}/${POST}`, body: null },
        { method: "PATCH", url: `${V4}/${POST}?updateMask=summary`, body: { summary: "Open on Monday" } },
      ],
      answer: post,
      gives: readPost,
      givesWithoutBody: NO_POST,
    },
  ],
};

const REVIEW = `${LOCATION}/reviews/r1`;
const reviews = (fetch: Fetch) => reviewsClient({ token: TOKEN, local: LOCATION, fetch });

const reviewsAndPhotos: Client = {
  name: "reviews and photos",
  timeoutMs: localPosts.timeoutMs,
  failure: localPosts.failure,
  calls: [
    {
      does: "list the reviews",
      run: (fetch) => reviews(fetch).list(),
      sends: [{ method: "GET", url: `${V4}/${LOCATION}/reviews?pageSize=50&orderBy=updateTime+desc`, body: null }],
      answer: { reviews: [{ name: REVIEW, starRating: "FIVE", createTime: "2026-12-01T10:00:00Z", comment: "Good bread", reviewer: { displayName: "Ana" } }] },
      gives: [{ id: REVIEW, autor: "Ana", estrelas: 5, texto: "Good bread", criadaEm: "2026-12-01T10:00:00Z", respostaGoogle: null }],
      givesWithoutBody: [],
    },
    {
      does: "reply to a review",
      run: (fetch) => reviews(fetch).reply(REVIEW, " Thanks "),
      sends: [{ method: "PUT", url: `${V4}/${REVIEW}/reply`, body: { comment: "Thanks" } }],
      answer: { comment: "Thanks, Ana" },
      gives: "Thanks, Ana",
      givesWithoutBody: "Thanks",
    },
    {
      does: "list the photos",
      run: (fetch) => listProfilePhotos({ token: TOKEN, location: LOCATION, fetch }),
      sends: [{ method: "GET", url: `${V4}/${LOCATION}/media?pageSize=100`, body: null }],
      answer: { mediaItems: [{ name: `${LOCATION}/media/m1`, mediaFormat: "PHOTO", googleUrl: "https://photos.example/m1" }] },
      gives: [{ name: `${LOCATION}/media/m1`, url: "https://photos.example/m1", thumbnailUrl: "https://photos.example/m1", category: null }],
      givesWithoutBody: [],
    },
  ],
};

const fields = (fetch: Fetch) => locationFieldsClient({ token: TOKEN, location: LOCATION, fetch });

const profileFields: Client = {
  name: "profile fields",
  timeoutMs: 15_000,
  failure: ({ code, text, textWithReasons }) => new LocationFieldsError(code, textWithReasons ?? text ?? null),
  calls: [
    {
      does: "read the categories in use",
      run: (fetch) => fields(fetch).ownCategories(),
      sends: [{ method: "GET", url: `${BUSINESS_INFO_V1}/locations/222?readMask=categories`, body: null }],
      answer: { categories: { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" } } },
      gives: { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" }, additionalCategories: [] },
      givesWithoutBody: null,
    },
    {
      does: "write the name",
      run: (fetch) => fields(fetch).write("title", "Corner Bakery", null),
      sends: [{ method: "PATCH", url: `${BUSINESS_INFO_V1}/locations/222?updateMask=title`, body: { title: "Corner Bakery" } }],
      answer: { title: "Corner Bakery" },
      gives: undefined,
      givesWithoutBody: undefined,
    },
    {
      does: "search the categories",
      run: (fetch) => searchCategories({ token: TOKEN, term: "bakery", regionCode: "br", languageCode: "en", fetch }),
      sends: [{ method: "GET", url: `${BUSINESS_INFO_V1}/categories?regionCode=BR&languageCode=en&filter=displayName%3Dbakery&view=BASIC&pageSize=10`, body: null }],
      answer: { categories: [{ name: "categories/gcid:bakery", displayName: "Bakery" }] },
      gives: [{ name: "categories/gcid:bakery", displayName: "Bakery" }],
      givesWithoutBody: [],
    },
  ],
};

const LISTING = { title: "Corner Bakery", profile: { description: "Fresh bread" } };
const readFields = { title: "Corner Bakery", description: "Fresh bread", hours: [], services: [], structuredCount: 0, category: null, canServices: true, linkMaps: null };
const READ_REQUEST = { method: "GET", url: `${INFO}/locations/222?readMask=${READ_LISTING}`, body: null };
const listing = (fetch: Fetch) => listingClient({ token: TOKEN, local: LOCATION, language: "en", fetch });

const googleListing: Client = {
  name: "listing",
  timeoutMs: 15_000,
  failure: ({ code, text }) => new GoogleListingError(code, text ?? null),
  calls: [
    {
      does: "read",
      run: (fetch) => listing(fetch).read(),
      sends: [READ_REQUEST],
      answer: LISTING,
      gives: readFields,
      givesWithoutBody: { ...readFields, title: "", description: "" },
    },
    {
      does: "save",
      run: (fetch) => listing(fetch).save({ descricao: "Bread at dawn" }),
      answers: (tested) => [good(LISTING), tested, good(LISTING)],
      sends: [READ_REQUEST, { method: "PATCH", url: `${INFO}/locations/222?updateMask=profile.description`, body: { profile: { description: "Bread at dawn" } } }, READ_REQUEST],
      answer: {},
      gives: { listing: readFields, raw: LISTING, mask: ["profile.description"] },
      givesWithoutBody: { listing: readFields, raw: LISTING, mask: ["profile.description"] },
    },
  ],
};

const NO_VIEWS = Object.fromEntries(METRICAS.map((metric) => [metric, new Map<string, number>()]));
const performance = (fetch: Fetch) => performanceClient({ token: TOKEN, local: LOCATION, fetch });

const performanceNumbers: Client = {
  name: "performance",
  timeoutMs: 15_000,
  failure: ({ code }) => new PerformanceError(code),
  calls: [
    {
      does: "read the days",
      run: (fetch) => performance(fetch).daily("2026-11-01", "2026-11-30"),
      sends: [
        {
          method: "GET",
          url: `${PERF}/locations/222:fetchMultiDailyMetricsTimeSeries?${METRICAS.map((metric) => `dailyMetrics=${metric}`).join("&")}&dailyRange.start_date.year=2026&dailyRange.start_date.month=11&dailyRange.start_date.day=1&dailyRange.end_date.year=2026&dailyRange.end_date.month=11&dailyRange.end_date.day=30`,
          body: null,
        },
      ],
      answer: { multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: [{ dailyMetric: "CALL_CLICKS", timeSeries: { datedValues: [{ date: { year: 2026, month: 11, day: 3 }, value: "4" }] } }] }] },
      gives: { ...NO_VIEWS, CALL_CLICKS: new Map([["2026-11-03", 4]]) },
      givesWithoutBody: NO_VIEWS,
    },
    {
      does: "read the search terms",
      run: (fetch) => performance(fetch).termos("2026-10-01", "2026-11-30"),
      sends: [
        {
          method: "GET",
          url: `${PERF}/locations/222/searchkeywords/impressions/monthly?monthlyRange.start_month.year=2026&monthlyRange.start_month.month=10&monthlyRange.end_month.year=2026&monthlyRange.end_month.month=11&pageSize=100`,
          body: null,
        },
      ],
      answer: { searchKeywordsCounts: [{ searchKeyword: "bakery", insightsValue: { value: "12" } }] },
      gives: [{ termo: "bakery", valor: 12, below: null }],
      givesWithoutBody: [],
    },
  ],
};

const searchConsoleOf = (fetch: Fetch) => searchConsoleClient({ token: TOKEN, fetch });

const searchConsole: Client = {
  name: "Search Console",
  timeoutMs: 20_000,
  failure: ({ code, searchConsole: own }) => new SearchConsoleError(own ?? code),
  whenCut: "empty",
  calls: [
    {
      does: "list the properties",
      run: (fetch) => searchConsoleOf(fetch).properties(),
      sends: [{ method: "GET", url: `${SC}/sites`, body: null }],
      answer: { siteEntry: [{ siteUrl: "sc-domain:bakery.example", permissionLevel: "siteOwner" }] },
      gives: [{ url: "sc-domain:bakery.example", permission: "siteOwner" }],
      givesWithoutBody: [],
    },
    {
      does: "query",
      run: (fetch) => searchConsoleOf(fetch).query("sc-domain:bakery.example", { startDate: "2026-11-01", endDate: "2026-11-28", dimensions: ["query"], rowLimit: 5 }),
      sends: [
        {
          method: "POST",
          url: `${SC}/sites/sc-domain%3Abakery.example/searchAnalytics/query`,
          body: { dataState: "final", startDate: "2026-11-01", endDate: "2026-11-28", dimensions: ["query"], rowLimit: 5 },
        },
      ],
      answer: { rows: [{ keys: ["bread"], clicks: 2, impressions: 40, ctr: 0.05, position: 3.5 }] },
      gives: [{ keys: ["bread"], clicks: 2, impressions: 40, ctr: 0.05, position: 3.5 }],
      givesWithoutBody: [],
    },
  ],
};

const refused = (error: Record<string, unknown>) => JSON.stringify({ error });
const PAGE = "<html>Error</html>";

const REFUSALS: Refusal[] = [
  { when: "400 with a sentence", status: 400, body: refused({ message: "  Invalid\n  value ", status: "INVALID_ARGUMENT" }), code: "recusado", text: "Invalid value" },
  {
    when: "400 with a sentence and reasons",
    status: 400,
    body: refused({ message: "Invalid value", details: [{ reason: "PIN_DROP_REQUIRED" }, { fieldViolations: [{ reason: "PIN_DROP_REQUIRED" }, { reason: "not a reason" }, { reason: "ADDRESS_TOO_LONG" }, {}] }, null, { reason: "THIRD" }, { reason: "FOURTH" }] }),
    code: "recusado",
    text: "Invalid value",
    textWithReasons: "Invalid value (PIN_DROP_REQUIRED, ADDRESS_TOO_LONG, THIRD)",
  },
  { when: "400 with reasons alone", status: 400, body: refused({ details: [{ reason: "PIN_DROP_REQUIRED" }] }), code: "recusado", textWithReasons: "Refused (PIN_DROP_REQUIRED)" },
  { when: "400 with a long sentence", status: 400, body: refused({ message: "word ".repeat(80) }), code: "recusado", text: "word ".repeat(40) },
  { when: "400 with a sentence that is not text", status: 400, body: refused({ message: 7, details: "none" }), code: "recusado" },
  { when: "400 with JSON of another shape", status: 400, body: JSON.stringify(["Invalid value"]), code: "recusado" },
  { when: "400 without a body", status: 400, body: "", code: "recusado" },
  { when: "400 that is not JSON", status: 400, body: PAGE, code: "recusado" },
  { when: "400 for the quota", status: 400, body: refused({ message: "Quota exceeded", status: "RESOURCE_EXHAUSTED" }), code: "limite" },
  { when: "400 for the rate", status: 400, body: refused({ message: "Slow down", details: [{ reason: "RATE_LIMIT_EXCEEDED" }] }), code: "limite" },
  { when: "401 with a sentence", status: 401, body: refused({ message: "Request had invalid authentication credentials.", status: "UNAUTHENTICATED" }), code: "token" },
  { when: "401 without a body", status: 401, body: "", code: "token" },
  { when: "403 without the permission", status: 403, body: refused({ message: "The caller does not have permission", status: "PERMISSION_DENIED" }), code: "permissao" },
  { when: "403 without a body", status: 403, body: "", code: "permissao" },
  { when: "403 for an API that is off, by reason", status: 403, body: refused({ message: "Off", details: [{ reason: "SERVICE_DISABLED" }] }), code: "api_desligada" },
  { when: "403 for an API that is off, by the older reason", status: 403, body: refused({ message: "Off", errors: [{ reason: "accessNotConfigured" }] }), code: "api_desligada" },
  { when: "403 for an API that is off, by the sentence", status: 403, body: refused({ message: "The API has not been used in project 1 before or it is disabled." }), code: "api_desligada" },
  { when: "403 for a missing scope, by reason", status: 403, body: refused({ message: "Denied", details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] }), code: "permissao", searchConsole: "escopo" },
  { when: "403 for a missing scope, by the older reason", status: 403, body: refused({ message: "Denied", errors: [{ reason: "insufficientPermissions" }] }), code: "permissao", searchConsole: "escopo" },
  { when: "403 for a missing scope, by the sentence", status: 403, body: refused({ message: "Request had insufficient authentication scopes." }), code: "permissao", searchConsole: "escopo" },
  { when: "403 for a missing scope and an API that is off", status: 403, body: refused({ details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }, { reason: "SERVICE_DISABLED" }] }), code: "api_desligada", searchConsole: "escopo" },
  { when: "403 for the quota, by the older reasons", status: 403, body: refused({ message: "Quota exceeded", errors: [{ domain: "usageLimits", reason: "quotaExceeded" }, { domain: "usageLimits", reason: "userRateLimitExceeded" }] }), code: "permissao" },
  { when: "404 with a sentence", status: 404, body: refused({ message: "Requested entity was not found.", status: "NOT_FOUND" }), code: "nao_encontrado" },
  { when: "404 that is not JSON", status: 404, body: PAGE, code: "nao_encontrado" },
  { when: "409", status: 409, body: refused({ message: "Already there", status: "ABORTED" }), code: "recusado", text: "Already there" },
  { when: "429 with a sentence", status: 429, body: refused({ message: "Quota exceeded", status: "RESOURCE_EXHAUSTED" }), code: "limite" },
  { when: "429 without a body", status: 429, body: "", code: "limite" },
  { when: "500 with a sentence", status: 500, body: refused({ message: "Internal error", status: "INTERNAL" }), code: "indisponivel" },
  { when: "500 without a body", status: 500, body: "", code: "indisponivel" },
  { when: "502 that is not JSON", status: 502, body: PAGE, code: "indisponivel" },
  { when: "503 for the quota", status: 503, body: refused({ message: "Quota exceeded", status: "RESOURCE_EXHAUSTED" }), code: "limite" },
  { when: "304", status: 304, body: null, code: "indisponivel" },
];

for (const client of [localPosts, googleListing, performanceNumbers, searchConsole, reviewsAndPhotos, profileFields]) {
  describe(`requests to Google: ${client.name}`, () => {
    it("sends the token, the address and the body, and reads the answer", async () => {
      for (const call of client.calls) {
        const google = fakeGoogle(answersOf(call, good(call.answer)));
        await expectOutcome(call.run(google.fetch), call.gives, call.does);
        assert.deepEqual(google.requests.map(({ method, url, body }) => ({ method, url, body })), call.sends, call.does);
        for (const { headers, body, timeoutMs, rest } of google.requests) {
          assert.deepEqual(headers, { Authorization: `Bearer ${TOKEN}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) });
          assert.deepEqual(rest, { cache: "no-store" });
          assert.equal(timeoutMs, client.timeoutMs);
        }
      }
    });

    it("reads an answer without a body, or one that is not JSON, as nothing", async () => {
      for (const call of client.calls) {
        for (const body of ["", "null", PAGE, '{"cut":']) {
          const google = fakeGoogle(answersOf(call, answer(200, body)));
          await expectOutcome(call.run(google.fetch), call.givesWithoutBody, `${call.does}: ${body}`);
        }
      }
    });

    it("gives every refusal its code and the text for the person", async () => {
      for (const call of client.calls) {
        for (const refusal of REFUSALS) {
          const google = fakeGoogle(answersOf(call, answer(refusal.status, refusal.body)));
          await expectOutcome(call.run(google.fetch), client.failure(refusal), `${call.does}: ${refusal.when}`);
        }
      }
    });

    it("says that Google is down when no answer comes, and keeps the token to itself", async () => {
      for (const call of client.calls) {
        for (const [when, tested] of [["no network", unreachable], ["too late", late]] as const) {
          const google = fakeGoogle(answersOf(call, tested));
          await expectOutcome(call.run(google.fetch), client.failure({ code: "indisponivel" }), `${call.does}: ${when}`);
        }
      }
    });

    it(client.whenCut === "empty" ? "reads an answer that stops halfway as one without a body" : "passes on the error of an answer that stops halfway", async () => {
      for (const call of client.calls) {
        for (const status of [200, 403]) {
          const google = fakeGoogle(answersOf(call, cut(status)));
          const withoutBody = status === 200 ? call.givesWithoutBody : client.failure({ code: "permissao" });
          await expectOutcome(call.run(google.fetch), client.whenCut === "empty" ? withoutBody : CONNECTION_LOST, `${call.does}: ${status}`);
        }
      }
    });
  });
}

describe("requests to Google: steps around a refusal", () => {
  it("reads the profile without its attributes when Google refuses them, and stops at any other failure", async () => {
    const read = (status: number) => fields(async (url) => (url.endsWith("/attributes") ? new Response("", { status }) : new Response(JSON.stringify(LISTING)))).read();
    for (const status of [400, 403, 404]) assert.equal((await read(status)).attributesRead, false);
    for (const [status, code] of [[401, "token"], [429, "limite"], [500, "indisponivel"]] as const) await expectOutcome(read(status), new LocationFieldsError(code), String(status));
  });

  it("answers with what was sent when the listing cannot be read again after a save", async () => {
    for (const failed of [answer(500, ""), unreachable, late, cut(200)]) {
      const google = fakeGoogle([good(LISTING), good({}), failed]);
      const sent = { ...LISTING, profile: { description: "Bread at dawn" } };
      await expectOutcome(listing(google.fetch).save({ descricao: "Bread at dawn" }), { listing: { ...readFields, description: "Bread at dawn" }, raw: sent, mask: ["profile.description"] }, "save");
    }
  });

  it("refuses a business without its Google address before any request", async () => {
    const { fetch } = fakeGoogle([]);
    const wrong = { token: TOKEN, local: "../222", fetch };
    assert.throws(() => localPostsClient(wrong), new LocalPostsError("nao_encontrado", "connection without the business"));
    assert.throws(() => listingClient(wrong), new GoogleListingError("nao_encontrado", "connection without the business"));
    assert.throws(() => performanceClient(wrong), new PerformanceError("nao_encontrado"));
    assert.throws(() => reviewsClient(wrong), new LocalPostsError("nao_encontrado", "connection without the business"));
    assert.throws(() => locationFieldsClient({ token: TOKEN, location: "../222", fetch }), new LocationFieldsError("nao_encontrado", "location without the business id"));
    await assert.rejects(listProfilePhotos({ token: TOKEN, location: "../222", fetch }), new LocalPostsError("nao_encontrado", "connection without the business"));
  });
});
