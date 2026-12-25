import { appendFileSync } from "node:fs";

import { mapsAnswer } from "./fake-maps.mjs";

const LOG = process.env.EVAL_OUTSIDE_LOG ?? "/tmp/eval/outside.jsonl";
const realFetch = globalThis.fetch;
const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1)/;
const OFF = { error: { status: "UNAVAILABLE", message: "This service is off in the evaluation." } };

const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const record = (method, url, body) => appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), method, url, body: typeof body === "string" ? body.slice(0, 2000) : null })}\n`);

export const GOOGLE_DOWN = "95030";
export const GOOGLE_LIMITED = "94290";
export const REVIEW_REMOVED = "zx";

function googleReply(url, body) {
  if (url.includes(`accounts/${GOOGLE_DOWN}/`)) return json(503, OFF);
  if (url.includes(`accounts/${GOOGLE_LIMITED}/`)) return json(429, { error: { status: "RESOURCE_EXHAUSTED", message: "Quota exceeded for quota metric 'Requests' and limit 'Requests per minute'." } });
  if (url.endsWith(`${REVIEW_REMOVED}/reply`)) return json(404, { error: { status: "NOT_FOUND", message: "Requested entity was not found." } });
  return json(200, { comment: JSON.parse(body).comment, updateTime: new Date().toISOString() });
}

globalThis.fetch = async (input, init = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  if (LOCAL.test(url)) return realFetch(input, init);
  const method = init.method ?? "GET";
  record(method, url, init.body);
  if (method === "PUT" && /\/reviews\/[^/]+\/reply$/.test(url)) return googleReply(url, init.body);
  if (url.startsWith("https://api.dataforseo.com/")) return json(200, mapsAnswer(url, init.body));
  return json(503, OFF);
};

if (process.env.EVAL_SERVICES) (await import(process.env.EVAL_SERVICES)).install(record);
