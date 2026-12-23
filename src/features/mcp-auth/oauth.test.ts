import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";

import { NextRequest } from "next/server";

import { EMAIL_CODE_CHECK_ENDPOINT, EMAIL_CODE_SEND_ENDPOINT } from "@/features/access/email-sign-in";
import { cookieHeader, fakeGoogle, googleSignIn, prepareDatabase, sessionCookieOf, stubNextRequest, TEST_BASE, setTestEnvironment, type GoogleProfile } from "@/platform/auth/test-support";

stubNextRequest();
setTestEnvironment();
const { directory, root } = prepareDatabase("mcp-auth-");
process.chdir(directory);

let profile: GoogleProfile = { sub: "0", email: "nobody@example.com", email_verified: true };
fakeGoogle(() => profile);

const { db } = await import("@/platform/db/db");
const { authHandler } = await import("./endpoints");
const { AUTHORIZE_LIMIT, overLimit, REGISTER_LIMIT, TOKEN_LIMIT } = await import("./http");
const { resourceMetadataUrl } = await import("./metadata");
const { connectTicket, readConnectTicket } = await import("./connect-ticket");
const { handoffReturn } = await import("./google-connect");
const { generateAccountKey } = await import("@/features/account-api/keys");
const { setRequestCookie } = await import("@/platform/auth/request-stub");
const { approveAgent } = await import("./consent-actions");
const { revokeAgentAction } = await import("./agents-actions");
const { activeAgents, deleteUnusedClients, UNUSED_CLIENT_MS } = await import("./store");
const { REGISTRATION_MAX_BYTES } = await import("./endpoints");
const scheduledRunsRoute = await import("@/app/api/cron/scheduled-runs/route");
const mcpRoute = await import("@/app/api/account/mcp/route");
const registerRoute = await import("@/app/oauth/register/route");
const tokenRoute = await import("@/app/oauth/token/route");
const revokeRoute = await import("@/app/oauth/revoke/route");
const authorizeRoute = await import("@/app/oauth/authorize/route");
const handoffRoute = await import("@/app/oauth/sign-in/route");
const signedInRoute = await import("@/app/signed-in/route");

type Json = Record<string, unknown>;
type Person = { userId: string; accountId: string; session: string };

const base = TEST_BASE;
const mcpUrl = `${base}/api/account/mcp`;
const issuer = `${base}/api/auth`;
let ipCounter = 0;
const nextIp = () => `198.51.100.${(ipCounter++ % 250) + 1}`;
const signIn = googleSignIn(authHandler, (who) => {
  profile = who;
});

const VERIFIER = "a".repeat(20) + "-verifier-" + "b".repeat(30);
const CHALLENGE = createHash("sha256").update(VERIFIER).digest("base64url");
const REDIRECT = "http://127.0.0.1:43123/callback";

function post(url: string, body: string, headers: Record<string, string>, ip = nextIp()): Request {
  return new Request(url, { method: "POST", headers: { "x-forwarded-for": ip, ...headers }, body });
}

function form(path: string, values: Record<string, string>, ip?: string): Request {
  return post(`${base}${path}`, new URLSearchParams(values).toString(), { "content-type": "application/x-www-form-urlencoded" }, ip);
}

async function register(redirectUris: unknown, ip?: string, extra: Json = {}): Promise<{ status: number; body: Json }> {
  const response = await registerRoute.POST(post(`${base}/oauth/register`, JSON.stringify({ client_name: "Test agent", redirect_uris: redirectUris, token_endpoint_auth_method: "none", ...extra }), { "content-type": "application/json" }, ip));
  return { status: response.status, body: (await response.json()) as Json };
}

async function newPerson(role = "dono", accountId?: string): Promise<Person> {
  const email = `agent-test-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const account = accountId ?? (await db.account.create({ data: { name: "Agent test bakery" } })).id;
  const user = await db.user.create({ data: { accountId: account, name: "Ada", email, role } });
  const signedIn = await signIn({ sub: `sub-${user.id}`, email, email_verified: true, name: "Ada" });
  return { userId: user.id, accountId: account, session: signedIn.session };
}

async function markPaid(accountId: string) {
  await db.creditMovement.create({ data: { accountId, type: "recarga", credits: 10, item: "pack", reference: `test:${accountId}:${Date.now()}:${Math.random()}`, balanceAfter: 10 } });
}

function authorizeUrl(clientId: string, values: Record<string, string> = {}): string {
  const params = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, code_challenge: CHALLENGE, code_challenge_method: "S256", state: "xyz", resource: mcpUrl, ...values });
  for (const [name, value] of Object.entries(values)) if (value === "") params.delete(name);
  return `${base}/oauth/authorize?${params.toString()}`;
}

async function authorize(clientId: string, session: string, values: Record<string, string> = {}): Promise<URL> {
  const response = await authorizeRoute.GET(new Request(authorizeUrl(clientId, values), { headers: { cookie: session, "x-forwarded-for": nextIp() } }));
  assert.ok([302, 303].includes(response.status), `authorize answered ${response.status}: ${await response.clone().text()}`);
  return new URL(response.headers.get("location") ?? "", base);
}

async function consent(session: string, consentPage: URL, accept = true): Promise<URL> {
  const response = await authHandler(post(`${base}/api/auth/oauth2/consent`, JSON.stringify({ accept, oauth_query: consentPage.search.slice(1) }), { "content-type": "application/json", cookie: session, origin: base }));
  assert.equal(response.status, 200, await response.clone().text());
  return new URL(String(((await response.json()) as Json).url));
}

async function codeFor(person: Person, clientId: string, values: Record<string, string> = {}): Promise<string> {
  let landing = await authorize(clientId, person.session, values);
  if (landing.pathname === "/oauth/consent") landing = await consent(person.session, landing);
  assert.equal(landing.origin + landing.pathname, REDIRECT, landing.href);
  assert.equal(landing.searchParams.get("state"), "xyz");
  return String(landing.searchParams.get("code"));
}

async function exchange(clientId: string, code: string, verifier = VERIFIER, extra: Record<string, string> = {}): Promise<{ status: number; body: Json }> {
  const response = await tokenRoute.POST(form("/oauth/token", { grant_type: "authorization_code", client_id: clientId, code, redirect_uri: REDIRECT, code_verifier: verifier, resource: mcpUrl, ...extra }));
  return { status: response.status, body: (await response.json()) as Json };
}

async function refresh(clientId: string, token: string): Promise<{ status: number; body: Json }> {
  const response = await tokenRoute.POST(form("/oauth/token", { grant_type: "refresh_token", client_id: clientId, refresh_token: token }));
  return { status: response.status, body: (await response.json()) as Json };
}

async function revoke(clientId: string, token: string): Promise<number> {
  return (await revokeRoute.POST(form("/oauth/revoke", { token, client_id: clientId }))).status;
}

async function mcp(bearer: string | null, method: string, params: Json = {}): Promise<{ status: number; body: Json; challenge: string | null }> {
  const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  if (bearer) headers.authorization = `Bearer ${bearer}`;
  const response = await mcpRoute.POST(new Request(mcpUrl, { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }));
  return { status: response.status, body: (await response.json()) as Json, challenge: response.headers.get("www-authenticate") };
}

async function callTool(bearer: string, name: string): Promise<{ isError: boolean; content: Json }> {
  const { body } = await mcp(bearer, "tools/call", { name, arguments: {} });
  const result = body.result as { isError: boolean; structuredContent?: Json; _meta?: { error: Json } };
  return { isError: result.isError, content: (result.isError ? result._meta?.error : result.structuredContent) ?? {} };
}

async function signInByCode(email: string): Promise<string> {
  const ask = (endpoint: string, body: Json) => authHandler(post(`${base}${endpoint}`, JSON.stringify(body), { "content-type": "application/json", origin: base }));
  assert.equal((await ask(EMAIL_CODE_SEND_ENDPOINT, { email, locale: "en" })).status, 200);
  const outbox = path.join(directory, "dados", "outbox");
  const mails = readdirSync(outbox).map((file) => JSON.parse(readFileSync(path.join(outbox, file), "utf8")) as { to: string; text: string });
  const code = /^\d{6}$/m.exec(mails.find((mail) => mail.to === email)?.text ?? "")?.[0];
  assert.ok(code);
  const signedIn = await ask(EMAIL_CODE_CHECK_ENDPOINT, { email, otp: code });
  assert.equal(signedIn.status, 200, await signedIn.clone().text());
  return sessionCookieOf(cookieHeader(signedIn));
}

async function connectedAgent(role = "dono"): Promise<{ person: Person; clientId: string; tokens: Json }> {
  const person = await newPerson(role);
  const clientId = String((await register([REDIRECT])).body.client_id);
  const { status, body } = await exchange(clientId, await codeFor(person, clientId));
  assert.equal(status, 200, JSON.stringify(body));
  return { person, clientId, tokens: body };
}

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("sign-in challenge", () => {
  it("the MCP endpoint answers 401 with the resource metadata address when nobody signed in", async () => {
    const { status, challenge } = await mcp(null, "initialize");
    assert.equal(status, 401);
    assert.ok(challenge?.startsWith("Bearer "));
    assert.ok(challenge?.includes(`resource_metadata="${resourceMetadataUrl(base)}"`), challenge ?? "");
    assert.ok(challenge?.includes('scope="read write run billing offline_access"'));
  });
});

describe("client registration", () => {
  it("accepts https, loopback and app link redirect URIs and registers a public client", async () => {
    for (const uris of [["https://agent.example.com/callback"], ["http://localhost:3999/cb", "http://127.0.0.1/cb"], ["cursor://anysphere.cursor-mcp/oauth/callback"], ["vscode://vscode.github-authentication/did-authenticate"], ["windsurf://codeium.windsurf/oauth/callback"], ["com.example.app:/oauth"], ["https://agent.example.com/cb", "zed://mcp/oauth/callback"]]) {
      const { status, body } = await register(uris);
      assert.equal(status, 201, `${JSON.stringify(uris)} ${JSON.stringify(body)}`);
      assert.ok(String(body.client_id).length >= 20);
      assert.equal(body.token_endpoint_auth_method, "none");
      assert.equal(body.client_secret, undefined);
      assert.ok(await db.authOAuthClient.findUnique({ where: { clientId: String(body.client_id) } }));
    }
  });

  it("refuses redirect URIs that are not https, loopback or an app link, have a fragment or are missing", async () => {
    for (const uris of [["http://agent.example.com/cb"], ["javascript:alert(1)"], ["myapp://callback"], ["cursor:callback"], ["https://agent.example.com/cb#x"], ["/relative"], [], "https://agent.example.com/cb", [42]]) {
      const { status, body } = await register(uris);
      assert.equal(status, 400, JSON.stringify(uris));
      assert.equal(body.error, "invalid_redirect_uri", JSON.stringify(uris));
    }
  });

  it("refuses a client that cannot use authorization_code with a code answer", async () => {
    for (const extra of [{ grant_types: ["client_credentials"] }, { grant_types: ["refresh_token"] }, { response_types: ["token"] }]) {
      const { status, body } = await register([REDIRECT], undefined, extra);
      assert.equal(status, 400, JSON.stringify(extra));
      assert.equal(body.error, "invalid_client_metadata");
    }
  });

  it("registers clients whose metadata has more than the server uses", async () => {
    for (const extra of [
      { grant_types: ["authorization_code", "refresh_token", "urn:ietf:params:oauth:grant-type:device_code"], response_types: ["code", "code id_token"] },
      { scope: "openid profile email", application_type: "web" },
      { scope: null, client_uri: null, logo_uri: "", policy_uri: null, contacts: [] },
    ]) {
      const { status, body } = await register([REDIRECT], undefined, extra);
      assert.equal(status, 201, `${JSON.stringify(extra)} ${JSON.stringify(body)}`);
      assert.deepEqual(body.grant_types, ["authorization_code", "refresh_token"]);
      assert.equal(body.scope, "read write run billing offline_access");
    }
  });

  it("gets a working token and refresh with no authentication method named, with client_secret_post and with client_secret_basic", async () => {
    const person = await newPerson();
    for (const method of [undefined, "client_secret_post", "client_secret_basic"]) {
      const { body: client } = await register([REDIRECT], undefined, { token_endpoint_auth_method: method });
      assert.equal(client.token_endpoint_auth_method, method ?? "none");
      const [id, secret] = [String(client.client_id), String(client.client_secret ?? "")];
      assert.equal(secret.length > 0, method !== undefined);
      const ask = async (values: Record<string, string>) => {
        const basic = method === "client_secret_basic";
        const credentials: Record<string, string> = basic ? {} : { client_id: id, ...(method ? { client_secret: secret } : {}) };
        const headers: Record<string, string> = { "content-type": "application/x-www-form-urlencoded", ...(basic ? { authorization: `Basic ${Buffer.from(`${id}:${secret}`).toString("base64")}` } : {}) };
        const response = await tokenRoute.POST(post(`${base}/oauth/token`, new URLSearchParams({ ...values, ...credentials, resource: mcpUrl }).toString(), headers));
        const answer = (await response.json()) as Json;
        assert.equal(response.status, 200, `${method} ${values.grant_type} ${JSON.stringify(answer)}`);
        return answer;
      };
      const first = await ask({ grant_type: "authorization_code", code: await codeFor(person, id), redirect_uri: REDIRECT, code_verifier: VERIFIER });
      const second = await ask({ grant_type: "refresh_token", refresh_token: String(first.refresh_token) });
      assert.equal((await mcp(String(second.access_token), "initialize")).status, 200);
    }
  });
});

describe("sign-in and consent", () => {
  it("sends a signed-out person to the sign-in handoff, which returns to /oauth/authorize after Google", async () => {
    const clientId = String((await register([REDIRECT])).body.client_id);
    const landing = await authorize(clientId, "");
    assert.equal(landing.pathname, "/oauth/sign-in");
    assert.ok(landing.searchParams.get("sig"));
    const back = handoffReturn(landing.searchParams);
    assert.ok(back?.startsWith("/oauth/authorize?"), back ?? "");
    const again = new URL(back!, base);
    assert.equal(again.searchParams.get("client_id"), clientId);
    assert.equal(again.searchParams.get("sig"), null);
    assert.equal(again.searchParams.get("exp"), null);
    assert.equal(handoffReturn(new URLSearchParams({ next: "https://evil.example/x" })), null);
    assert.equal(handoffReturn(new URLSearchParams({ next: "/oauth/authorize?client_id=x" })), "/oauth/authorize?client_id=x");
  });

  it("brings a person who signs in with an emailed code back to the consent screen, and the agent connects", async () => {
    const clientId = String((await register([REDIRECT])).body.client_id);
    const handoff = await handoffRoute.GET(new NextRequest(await authorize(clientId, "")));
    assert.equal(new URL(handoff.headers.get("location") ?? "").pathname, "/signup");
    const session = await signInByCode(`mcp-code-${Date.now()}@example.com`);
    setRequestCookie(`${session}; ${decodeURIComponent(cookieHeader(handoff))}`);
    const landing = await signedInRoute.GET(new Request(`${base}/signed-in`));
    setRequestCookie("");
    const back = new URL(landing.headers.get("location") ?? "");
    assert.equal(back.origin + back.pathname, `${base}/oauth/authorize`);
    const consentPage = new URL((await authorizeRoute.GET(new Request(back, { headers: { cookie: session, "x-forwarded-for": nextIp() } }))).headers.get("location") ?? "", base);
    assert.equal(consentPage.pathname, "/oauth/consent");
    const answer = await consent(session, consentPage);
    assert.equal(answer.origin + answer.pathname, REDIRECT);
    const tokens = await exchange(clientId, String(answer.searchParams.get("code")));
    assert.equal(tokens.status, 200, JSON.stringify(tokens.body));
    assert.equal((await mcp(String(tokens.body.access_token), "tools/list")).status, 200);
  });

  it("shows the consent screen the first time, and the approve action sends the code back with state and iss", async () => {
    const person = await newPerson();
    const clientId = String((await register([REDIRECT])).body.client_id);
    const consentPage = await authorize(clientId, person.session);
    assert.equal(consentPage.pathname, "/oauth/consent");
    assert.equal(consentPage.searchParams.get("client_id"), clientId);
    assert.deepEqual(consentPage.searchParams.get("scope")?.split(" "), ["read", "write", "run", "billing", "offline_access"]);
    setRequestCookie(person.session);
    const data = new FormData();
    data.set("oauth_query", consentPage.search.slice(1));
    const redirected = await approveAgent(data).then(
      () => null,
      (error: Error & { digest?: string }) => String(error.digest ?? "").split(";")[2] ?? null,
    );
    setRequestCookie("");
    assert.ok(redirected);
    const answer = new URL(redirected!);
    assert.equal(answer.origin + answer.pathname, REDIRECT);
    assert.ok(answer.searchParams.get("code"));
    assert.equal(answer.searchParams.get("state"), "xyz");
    assert.equal(answer.searchParams.get("iss"), issuer);
    const second = await authorize(clientId, person.session);
    assert.equal(second.origin + second.pathname, REDIRECT, "consent is remembered");
  });

  it("maps the requested scopes onto the key scopes and grants all four when none is asked", async () => {
    const person = await newPerson();
    const scopesOf = async (scope: string) => {
      const clientId = String((await register([REDIRECT])).body.client_id);
      const tokens = await exchange(clientId, await codeFor(person, clientId, { scope }));
      return String(tokens.body.scope).split(" ").sort();
    };
    assert.deepEqual(await scopesOf(""), ["billing", "offline_access", "read", "run", "write"]);
    assert.deepEqual(await scopesOf("read offline_access"), ["offline_access", "read"]);
    assert.deepEqual(await scopesOf("billing read openid"), ["billing", "offline_access", "read"]);
  });

  it("refuses an unknown client or redirect URI without redirecting to it, and sends other errors back with state", async () => {
    const person = await newPerson();
    const clientId = String((await register([REDIRECT])).body.client_id);
    for (const values of [{ client_id: "unknown-client" }, { redirect_uri: "https://evil.example/cb" }] as Record<string, string>[]) {
      let landing = await authorize(clientId, person.session, values);
      if (landing.pathname === "/api/auth/error") landing = new URL(String((await authHandler(new Request(landing.href))).headers.get("location")), base);
      assert.equal(landing.origin + landing.pathname, `${base}/oauth/consent`, landing.href);
      assert.ok(landing.searchParams.get("error"));
      assert.equal(landing.searchParams.get("sig"), null);
    }
    const loopbackPort = await authorize(clientId, person.session, { redirect_uri: "http://127.0.0.1:5555/callback" });
    assert.ok(["/oauth/consent"].includes(loopbackPort.pathname) || loopbackPort.port === "5555", loopbackPort.href);
    for (const [values, error] of [
      [{ code_challenge_method: "plain" }, "invalid_request"],
      [{ response_type: "token" }, "unsupported_response_type"],
      [{ scope: "admin" }, "invalid_scope"],
      [{ resource: "https://other.example/mcp" }, "invalid_target"],
    ] as const) {
      const landing = await authorize(clientId, person.session, values);
      assert.equal(landing.origin + landing.pathname, REDIRECT, JSON.stringify(values));
      const answer = new URLSearchParams(landing.hash ? landing.hash.slice(1) : landing.search);
      assert.equal(answer.get("error"), error, `${JSON.stringify(values)} ${landing.href}`);
      assert.equal(answer.get("state"), "xyz");
    }
  });

  it("an analyst cannot approve: the consent ends with access_denied", async () => {
    const owner = await newPerson();
    const analyst = await newPerson("analista", owner.accountId);
    const clientId = String((await register([REDIRECT])).body.client_id);
    const consentPage = await authorize(clientId, analyst.session);
    setRequestCookie(analyst.session);
    const data = new FormData();
    data.set("oauth_query", consentPage.search.slice(1));
    const redirected = await approveAgent(data).then(
      () => null,
      (error: Error & { digest?: string }) => String(error.digest ?? "").split(";")[2] ?? null,
    );
    setRequestCookie("");
    assert.equal(new URL(redirected!).searchParams.get("error"), "access_denied");
  });
});

describe("authorization code with PKCE", () => {
  it("issues a one-hour access token and a rotating refresh token, stored only as hashes", async () => {
    const { tokens } = await connectedAgent();
    assert.match(String(tokens.access_token), /^omsat_/);
    assert.match(String(tokens.refresh_token), /^omsrt_/);
    assert.equal(String(tokens.token_type).toLowerCase(), "bearer");
    assert.equal(tokens.expires_in, 3600);
    const raw = [String(tokens.access_token), String(tokens.refresh_token)];
    assert.equal(await db.authOAuthAccessToken.count({ where: { token: { in: raw } } }), 0);
    assert.equal(await db.authOAuthRefreshToken.count({ where: { token: { in: raw } } }), 0);
  });

  it("refuses a wrong verifier, a reused code and a code sent by another client or with another redirect_uri", async () => {
    const person = await newPerson();
    const clientId = String((await register([REDIRECT])).body.client_id);
    assert.equal((await exchange(clientId, await codeFor(person, clientId), "c".repeat(50))).body.error, "invalid_grant");
    const code = await codeFor(person, clientId);
    assert.equal((await exchange(clientId, code)).status, 200);
    assert.equal((await exchange(clientId, code)).body.error, "invalid_grant");
    const otherId = String((await register([REDIRECT])).body.client_id);
    assert.ok(["invalid_grant", "invalid_client"].includes(String((await exchange(otherId, await codeFor(person, clientId))).body.error)));
    assert.equal((await exchange(clientId, await codeFor(person, clientId), VERIFIER, { redirect_uri: "http://127.0.0.1:43123/other" })).body.error, "invalid_grant");
    const unknown = await tokenRoute.POST(form("/oauth/token", { grant_type: "authorization_code", client_id: "unknown-client", code: "x", redirect_uri: REDIRECT, code_verifier: VERIFIER }));
    assert.equal(((await unknown.json()) as Json).error, "invalid_client");
  });
});

describe("refresh tokens", () => {
  it("rotate on every use, and a reused one stops working", async () => {
    const { person, clientId, tokens } = await connectedAgent();
    await markPaid(person.accountId);
    const rotated = await refresh(clientId, String(tokens.refresh_token));
    assert.equal(rotated.status, 200, JSON.stringify(rotated.body));
    assert.notEqual(rotated.body.refresh_token, tokens.refresh_token);
    assert.notEqual(rotated.body.access_token, tokens.access_token);
    assert.equal((await mcp(String(rotated.body.access_token), "tools/list")).status, 200);
    assert.equal((await refresh(clientId, String(tokens.refresh_token))).body.error, "invalid_grant");
  });

  it("refuses one sent by another client, and keep working after the person signs out of the browser", async () => {
    const { person, clientId, tokens } = await connectedAgent();
    const otherId = String((await register([REDIRECT])).body.client_id);
    assert.ok(["invalid_grant", "invalid_client"].includes(String((await refresh(otherId, String(tokens.refresh_token))).body.error)));
    await db.authSession.deleteMany({ where: { userId: person.userId } });
    assert.equal((await refresh(clientId, String(tokens.refresh_token))).status, 200);
  });
});

describe("revocation", () => {
  it("revoking the access token stops it at once; revoking the refresh token ends refreshing", async () => {
    const { person, clientId, tokens } = await connectedAgent();
    await markPaid(person.accountId);
    const revokedAccess = await revokeRoute.POST(form("/oauth/revoke", { token: String(tokens.access_token), client_id: clientId }));
    assert.equal(revokedAccess.status, 200, await revokedAccess.clone().text());
    assert.equal((await mcp(String(tokens.access_token), "tools/list")).status, 401);
    const fresh = await refresh(clientId, String(tokens.refresh_token));
    assert.equal(fresh.status, 200, JSON.stringify(fresh.body));
    assert.equal(await revoke(clientId, String(fresh.body.refresh_token)), 200);
    assert.equal((await refresh(clientId, String(fresh.body.refresh_token))).body.error, "invalid_grant");
    const unknownRevoke = await revokeRoute.POST(form("/oauth/revoke", { token: "omsat_unknown", client_id: clientId }));
    assert.equal(unknownRevoke.status, 200, await unknownRevoke.clone().text());
  });

  it("Connected agents lists the agent and Disconnect revokes every token of it", async () => {
    const { person, tokens } = await connectedAgent();
    await markPaid(person.accountId);
    const agents = await activeAgents(person.accountId);
    assert.equal(agents.length, 1);
    assert.equal(agents[0]!.client.name, "Test agent");
    assert.deepEqual(agents[0]!.scopes, ["read", "write", "run", "billing"]);
    setRequestCookie(person.session);
    const data = new FormData();
    data.set("id", agents[0]!.id);
    await revokeAgentAction(data).catch(() => undefined);
    setRequestCookie("");
    assert.equal((await activeAgents(person.accountId)).length, 0);
    assert.equal((await mcp(String(tokens.access_token), "tools/list")).status, 401);
  });
});

describe("the MCP endpoint", () => {
  it("accepts an OAuth access token and an account API key", async () => {
    const { person, tokens } = await connectedAgent();
    await markPaid(person.accountId);
    const viaToken = await mcp(String(tokens.access_token), "tools/list");
    assert.equal(viaToken.status, 200);
    const names = ((viaToken.body.result as { tools: Array<{ name: string }> }).tools ?? []).map((tool) => tool.name);
    assert.ok(names.includes("connect_google_business") && names.includes("get_google_connection") && names.includes("get_account"));
    const account = await callTool(String(tokens.access_token), "get_account");
    assert.equal(account.isError, false);
    assert.equal((account.content.key as Json).name, "Test agent");

    const generated = generateAccountKey();
    await db.accountApiKey.create({ data: { accountId: person.accountId, name: "key", prefix: generated.prefix, hash: generated.hash, scopes: ["read"], createdById: person.userId } });
    assert.equal((await mcp(generated.key, "tools/list")).status, 200);
    const wrong = await mcp("oms_" + "x".repeat(40), "tools/list");
    assert.equal(wrong.status, 401);
    assert.ok(wrong.challenge?.includes('error="invalid_token"'));
  });

  it("refuses a token issued for another resource, and an expired one", async () => {
    const { person, tokens } = await connectedAgent();
    await markPaid(person.accountId);
    const where = { userId: person.userId };
    await db.authOAuthAccessToken.updateMany({ where, data: { resources: JSON.stringify(["https://other.example/mcp"]) } });
    const refused = await mcp(String(tokens.access_token), "tools/list");
    assert.equal(refused.status, 401);
    assert.ok(refused.challenge?.includes('error="invalid_token"'));
    await db.authOAuthAccessToken.updateMany({ where, data: { resources: JSON.stringify([mcpUrl]) } });
    assert.equal((await mcp(String(tokens.access_token), "tools/list")).status, 200);
    await db.authOAuthAccessToken.updateMany({ where, data: { expiresAt: new Date(Date.now() - 1000) } });
    assert.equal((await mcp(String(tokens.access_token), "tools/list")).status, 401);
  });

  it("a locked account reaches only the actions that let it buy, and everything after the first purchase with the same token", async () => {
    const { person, tokens } = await connectedAgent();
    const bearer = String(tokens.access_token);
    assert.equal((await callTool(bearer, "get_account")).isError, false);
    assert.equal((await callTool(bearer, "list_credit_packs")).isError, false);
    const locked = await callTool(bearer, "list_profiles");
    assert.equal(locked.isError, true);
    assert.deepEqual([locked.content.status, locked.content.code], [402, "payment_required"]);
    await markPaid(person.accountId);
    assert.equal((await callTool(bearer, "list_profiles")).isError, false);
    const google = await callTool(bearer, "get_google_connection");
    assert.equal(google.isError, false);
    assert.equal(google.content.chooseUrl, `${base}/app/connections/businesses`);
  });

  it("respects the team role of the person who approved the agent", async () => {
    const { person, tokens } = await connectedAgent();
    await markPaid(person.accountId);
    assert.equal((await callTool(String(tokens.access_token), "get_account")).isError, false);
    await db.user.update({ where: { id: person.userId }, data: { role: "leitor" } });
    assert.equal((await mcp(String(tokens.access_token), "tools/list")).status, 401);
    await db.user.update({ where: { id: person.userId }, data: { role: "gerente" } });
    assert.equal((await mcp(String(tokens.access_token), "tools/list")).status, 200);
    const reader = await newPerson("analista", person.accountId);
    const { mayConnectAgents } = await import("./person");
    assert.equal(await mayConnectAgents(reader.userId, person.accountId), false);
    assert.equal(await mayConnectAgents(person.userId, person.accountId), true);
  });

  it("connect_google_business returns a one-hour link with a QR code", async () => {
    const { person, tokens } = await connectedAgent();
    await markPaid(person.accountId);
    const link = await callTool(String(tokens.access_token), "connect_google_business");
    assert.equal(link.isError, false);
    const url = new URL(String(link.content.url));
    assert.equal(`${url.origin}${url.pathname}`, `${base}/oauth/google`);
    assert.equal(await readConnectTicket(url.searchParams.get("t")), person.accountId);
    assert.match(String(link.content.qrPngDataUrl), /^data:image\/png;base64,/);
  });
});

describe("connect tickets", () => {
  it("are bound to the account, expire and cannot be edited", async () => {
    const { ticket } = await connectTicket("account-a");
    assert.equal(await readConnectTicket(ticket), "account-a");
    assert.equal(await readConnectTicket(ticket.replace("account-a", "account-b")), null);
    assert.equal(await readConnectTicket(ticket, Date.now() + 2 * 60 * 60_000), null);
    assert.equal(await readConnectTicket("nonsense"), null);
  });
});

describe("rate limits per address", () => {
  it("/register lets a chat app register many people from one address, and refuses the ones over the hourly limit, on the public URL and on the Better Auth one", async () => {
    const ip = "203.0.113.7";
    assert.equal(REGISTER_LIMIT.max, 300);
    for (let attempt = 1; attempt < REGISTER_LIMIT.max; attempt += 1) assert.equal(overLimit(REGISTER_LIMIT, ip), false);
    assert.equal((await register([REDIRECT], ip)).status, 201);
    const limited = await registerRoute.POST(post(`${base}/oauth/register`, JSON.stringify({ redirect_uris: [REDIRECT] }), { "content-type": "application/json" }, ip));
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
    const direct = await authHandler(post(`${base}/api/auth/oauth2/register`, JSON.stringify({ redirect_uris: [REDIRECT] }), { "content-type": "application/json" }, ip));
    assert.equal(direct.status, 429);
    assert.equal((await register([REDIRECT], "203.0.113.8")).status, 201);
  });

  it("/token refuses the calls over 600 in a minute from one address", async () => {
    const ip = "203.0.113.9";
    assert.equal(TOKEN_LIMIT.max, 600);
    for (let attempt = 1; attempt < TOKEN_LIMIT.max; attempt += 1) assert.equal(overLimit(TOKEN_LIMIT, ip), false);
    assert.notEqual((await tokenRoute.POST(form("/oauth/token", { grant_type: "refresh_token", client_id: "unknown-client", refresh_token: "x" }, ip))).status, 429);
    assert.equal((await tokenRoute.POST(form("/oauth/token", { grant_type: "refresh_token", client_id: "unknown-client", refresh_token: "x" }, ip))).status, 429);
  });

  it("/authorize allows 30 views a minute per address", () => {
    const ip = "203.0.113.10";
    for (let attempt = 0; attempt < 30; attempt += 1) assert.equal(overLimit(AUTHORIZE_LIMIT, ip), false);
    assert.equal(overLimit(AUTHORIZE_LIMIT, ip), true);
  });
});

describe("registration body size", () => {
  const padded = (bytes: number) => JSON.stringify({ client_name: "x".repeat(bytes), redirect_uris: [REDIRECT] });

  it("refuses a body over 16 KB with 413 on the public URL and on the Better Auth one, and stores no client", async () => {
    const before = await db.authOAuthClient.count();
    const big = padded(REGISTRATION_MAX_BYTES + 10);
    const aliased = await registerRoute.POST(post(`${base}/oauth/register`, big, { "content-type": "application/json" }));
    assert.equal(aliased.status, 413);
    assert.equal(((await aliased.json()) as Json).error, "invalid_client_metadata");
    assert.equal(aliased.headers.get("access-control-allow-origin"), "*");
    assert.equal((await authHandler(post(`${base}/api/auth/oauth2/register`, big, { "content-type": "application/json" }))).status, 413);
    const declared = await registerRoute.POST(post(`${base}/oauth/register`, padded(10), { "content-type": "application/json", "content-length": String(REGISTRATION_MAX_BYTES + 1) }));
    assert.equal(declared.status, 413);
    const chunk = new TextEncoder().encode(" ".repeat(4096));
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        if (sent > 64) controller.close();
        else controller.enqueue(chunk);
      },
    });
    const streamed = await registerRoute.POST(new Request(`${base}/oauth/register`, { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": nextIp() }, body: stream, duplex: "half" } as RequestInit));
    assert.equal(streamed.status, 413);
    assert.ok(sent < 64, `read ${sent} chunks`);
    assert.equal(await db.authOAuthClient.count(), before);
  });

  it("still registers a client whose body is just under 16 KB", async () => {
    const { status } = await register([REDIRECT], undefined, { client_name: "y".repeat(REGISTRATION_MAX_BYTES - 400) });
    assert.equal(status, 201);
  });
});

describe("unused client cleanup", () => {
  it("deletes clients registered over 24 h ago that never got a consent or a token, from the hourly cron", async () => {
    const stale = String((await register([REDIRECT])).body.client_id);
    const fresh = String((await register([REDIRECT])).body.client_id);
    const { clientId: used } = await connectedAgent();
    const old = new Date(Date.now() - UNUSED_CLIENT_MS - 60_000);
    await db.authOAuthClient.updateMany({ where: { clientId: { in: [stale, used] } }, data: { createdAt: old } });
    assert.equal(await deleteUnusedClients(new Date(Date.now() - UNUSED_CLIENT_MS)), 0);
    process.env.CRON_SECRET = "cron-test-secret";
    const response = await scheduledRunsRoute.GET(new Request(`${base}/api/cron/scheduled-runs`, { headers: { authorization: "Bearer cron-test-secret" } }));
    assert.equal(response.status, 200);
    assert.ok(Number(((await response.json()) as Json).unusedOAuthClients) >= 1);
    const left = new Set((await db.authOAuthClient.findMany({ where: { clientId: { in: [stale, fresh, used] } }, select: { clientId: true } })).map((row) => row.clientId));
    assert.deepEqual([left.has(stale), left.has(fresh), left.has(used)], [false, true, true]);
  });
});

