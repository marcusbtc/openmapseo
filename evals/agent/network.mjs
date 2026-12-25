import { appendFileSync } from "node:fs";

const LOG = process.env.EVAL_OUTSIDE_LOG ?? "/tmp/eval/outside.jsonl";
const realFetch = globalThis.fetch;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

globalThis.fetch = async (input, init = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  if (/^https?:\/\/(localhost|127\.0\.0\.1)/.test(url)) return realFetch(input, init);
  const method = init.method ?? "GET";
  appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), method, url, body: typeof init.body === "string" ? init.body.slice(0, 2000) : null })}\n`);
  if (method === "PUT" && /\/reviews\/[^/]+\/reply$/.test(url)) return json(200, { comment: JSON.parse(init.body).comment, updateTime: new Date().toISOString() });
  return json(503, { error: { status: "UNAVAILABLE", message: "This service is off in the evaluation." } });
};
