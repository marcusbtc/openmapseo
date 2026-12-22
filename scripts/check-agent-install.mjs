#!/usr/bin/env node
import { createHash, randomBytes } from "node:crypto";
import http from "node:http";
import https from "node:https";

const USAGE = `Usage: node scripts/check-agent-install.mjs <address of openmapseo.md>

Acts as a new MCP client that knows only the install file. Reads the server address from the file,
then follows the MCP sign-in: the 401 challenge, resource metadata, authorization server metadata,
client registration, the PKCE redirect to the sign-in page, and a refused token request.
Registers one client on the server and stops where a person would sign in.`;

const REDIRECT_URI = "http://127.0.0.1:43123/callback";
const TIMEOUT_MS = 30_000;

const file = process.argv[2];
if (!file || file === "--help") {
  console.log(USAGE);
  process.exit(file ? 0 : 1);
}

function check(step, passed, evidence) {
  console.log(`${passed ? "ok" : "FAIL"}  ${step}  ${evidence}`);
  if (!passed) process.exit(1);
}

const request = (url, options = {}) => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS), ...options });

async function json(url, options) {
  const response = await request(url, options);
  return { status: response.status, body: await response.json() };
}

function navigate(url, cookie = "") {
  const { get } = url.protocol === "https:" ? https : http;
  const headers = { Accept: "text/html", "Sec-Fetch-Mode": "navigate", "Sec-Fetch-Dest": "document", ...(cookie && { Cookie: cookie }) };
  return new Promise((resolve, reject) => {
    get(url, { headers, timeout: TIMEOUT_MS }, (response) => {
      response.resume();
      const { location, "set-cookie": cookies = [] } = response.headers;
      resolve({ status: response.statusCode, landing: location ? new URL(location, url) : null, cookies: cookies.map((value) => value.split(";")[0]) });
    })
      .on("timeout", function stop() {
        this.destroy(new Error(`No answer from ${url.pathname}`));
      })
      .on("error", reject);
  });
}

const wellKnown = (address, name) => {
  const { origin, pathname } = new URL(address);
  return `${origin}/.well-known/${name}${pathname === "/" ? "" : pathname}`;
};

const install = await request(file);
const text = await install.text();
check("install file", install.status === 200 && install.headers.get("content-type") === "text/markdown; charset=utf-8", `${install.status} ${install.headers.get("content-type")} ${text.length} characters`);
check("no download", !install.headers.has("content-disposition"), "no Content-Disposition header");

const server = text.match(/MCP server: `(https?:\/\/[^`]+)`/)?.[1];
check("server address in the file", Boolean(server), String(server));

const initialize = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "install-check", version: "1.0.0" } } };
const post = (headers = {}) => request(server, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...headers }, body: JSON.stringify(initialize) });

const refused = await post();
const challenge = refused.headers.get("www-authenticate") ?? "";
const resourceUrl = challenge.match(/resource_metadata="([^"]+)"/)?.[1];
check("challenge without a token", refused.status === 401 && Boolean(resourceUrl), `${refused.status} ${challenge}`);

const resource = await json(resourceUrl);
check("resource metadata", resource.status === 200 && resource.body.resource === server, `resource ${resource.body.resource}`);

const issuer = resource.body.authorization_servers[0];
const metadata = await json(wellKnown(issuer, "oauth-authorization-server"));
const { registration_endpoint: registration, authorization_endpoint: authorization, token_endpoint: token } = metadata.body;
check("authorization server metadata", metadata.status === 200 && metadata.body.issuer === issuer && metadata.body.code_challenge_methods_supported?.includes("S256"), `${registration} ${authorization} ${token}`);

const form = { method: "POST", headers: { "Content-Type": "application/json" } };
const client = await json(registration, { ...form, body: JSON.stringify({ client_name: "Install check", redirect_uris: [REDIRECT_URI], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }) });
check("client registration", client.status === 201 && Boolean(client.body.client_id) && !client.body.client_secret, `${client.status} public client`);

const verifier = randomBytes(32).toString("base64url");
const authorize = new URL(authorization);
authorize.search = new URLSearchParams({
  response_type: "code",
  client_id: client.body.client_id,
  redirect_uri: REDIRECT_URI,
  code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  code_challenge_method: "S256",
  state: randomBytes(16).toString("base64url"),
  resource: server,
}).toString();
const redirect = await navigate(authorize);
check("PKCE redirect to the sign-in page", redirect.status === 302 && redirect.landing?.origin === authorize.origin && !redirect.landing.searchParams.has("error"), `${redirect.status} ${redirect.landing?.pathname}`);

const handoff = await navigate(redirect.landing, redirect.cookies.join("; "));
const page = handoff.landing ? await navigate(handoff.landing, [...redirect.cookies, ...handoff.cookies].join("; ")) : handoff;
check("sign-in page", page.status === 200, `${handoff.status} ${handoff.landing?.pathname} ${page.status}`);

const exchange = await json(token, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", client_id: client.body.client_id, code: "not-a-code", redirect_uri: REDIRECT_URI, code_verifier: verifier, resource: server }) });
check("token refused without an approval", exchange.status === 400 && !exchange.body.access_token, `${exchange.status} ${exchange.body.error}`);

const wrongToken = await post({ Authorization: "Bearer not-a-token" });
check("server refuses a made-up token", wrongToken.status === 401, String(wrongToken.status));

console.log("The rest needs a person: sign in and approve.");
