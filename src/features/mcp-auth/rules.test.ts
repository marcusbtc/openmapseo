import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { NEW_PERSON_STEPS } from "./instructions";
import { requestedScopes, scopeSubset } from "./oauth-scopes";
import { redirectUriMatches, redirectUriProblem } from "./redirect-uri";
import { parseRegistration } from "./registration";
import { acceptedResources, canonicalResource, resourceFor } from "./resource";
import { safeReturnPath, signInDestination } from "./return-rule";

function keyPaths(value: unknown, prefix = ""): string[] {
  if (!value || typeof value !== "object") return [prefix];
  return Object.entries(value).flatMap(([key, child]) => keyPaths(child, prefix ? `${prefix}.${key}` : key));
}

describe("redirect URIs", () => {
  it("allow https anywhere and http only on loopback", () => {
    assert.equal(redirectUriProblem("https://agent.example/api/mcp/auth_callback"), null);
    assert.equal(redirectUriProblem("http://localhost:6274/oauth/callback"), null);
    assert.equal(redirectUriProblem("http://127.0.0.1/cb"), null);
    assert.equal(redirectUriProblem("http://[::1]:8080/cb"), null);
    assert.equal(redirectUriProblem("cursor://anysphere.cursor-mcp/oauth/callback"), null);
    assert.equal(redirectUriProblem("vscode://vscode.github-authentication/did-authenticate"), null);
    for (const bad of ["cursor:callback", "cursor:///oauth/callback", "vscode-evil://x/cb"]) assert.ok(redirectUriProblem(bad), bad);
    for (const bad of ["http://example.com/cb", "http://localhost.evil.com/cb", "ftp://x/cb", "myapp://callback/cb", "https://a.example/cb#frag", "https://user:pw@a.example/cb", "", 5]) assert.ok(redirectUriProblem(bad), String(bad));
  });

  it("match exactly, except the port of a loopback address", () => {
    const registered = ["http://127.0.0.1/callback", "https://app.example/cb"];
    assert.ok(redirectUriMatches(registered, "http://127.0.0.1:51234/callback"));
    assert.ok(redirectUriMatches(registered, "https://app.example/cb"));
    assert.ok(!redirectUriMatches(registered, "https://app.example/cb2"));
    assert.ok(!redirectUriMatches(registered, "https://app.example:444/cb"));
    assert.ok(!redirectUriMatches(registered, "http://localhost:51234/callback"));
    assert.ok(!redirectUriMatches(registered, "http://127.0.0.1:51234/other"));
  });

  it("are checked when a client registers", () => {
    assert.ok("error" in parseRegistration({ redirect_uris: ["http://evil.example/cb"] }));
    assert.ok("error" in parseRegistration(null));
    assert.ok("error" in parseRegistration({ redirect_uris: [REDIRECTS[0]], response_types: ["token"] }));
    const ok = parseRegistration({ client_name: "  Example\u0000 Agent ", redirect_uris: REDIRECTS });
    assert.ok(!("error" in ok));
    if (!("error" in ok)) assert.equal(ok.name, "Example Agent");
  });
});

const REDIRECTS = ["http://localhost:1/cb", "http://localhost:1/cb"];

describe("resource indicators", () => {
  it("accept this server's origin and MCP address, in any letter case and with a trailing slash", () => {
    const base = "https://oms.example";
    assert.deepEqual(acceptedResources(base), ["https://oms.example", "https://oms.example/api/account/mcp"]);
    assert.equal(resourceFor(base, "HTTPS://OMS.EXAMPLE/api/account/mcp/"), "https://oms.example/api/account/mcp");
    assert.equal(resourceFor(base, undefined), "https://oms.example/api/account/mcp");
    assert.equal(resourceFor(base, "https://other.example/api/account/mcp"), null);
    assert.equal(resourceFor(base, "https://oms.example/api/account/v1"), null);
    assert.equal(canonicalResource("https://oms.example/mcp#x"), null);
  });
});

describe("scopes", () => {
  it("map onto the key scopes", () => {
    assert.deepEqual(requestedScopes(undefined), ["read", "write", "run", "billing"]);
    assert.deepEqual(requestedScopes("offline_access"), ["read", "write", "run", "billing"]);
    assert.deepEqual(requestedScopes("run read"), ["read", "run"]);
    assert.equal(requestedScopes("admin"), null);
    assert.ok(scopeSubset("read", ["read", "write"]));
    assert.ok(!scopeSubset("billing", ["read"]));
  });
});

describe("returning after sign-in", () => {
  it("only goes back to the consent screen or the Google connect start on this site", () => {
    assert.equal(safeReturnPath("/oauth/authorize?client_id=a&state=b"), "/oauth/authorize?client_id=a&state=b");
    assert.equal(safeReturnPath("/oauth/google?t=abc"), "/oauth/google?t=abc");
    assert.equal(safeReturnPath("/oauth/consent?client_id=a"), null);
    for (const bad of ["//evil.example/oauth/authorize", "https://evil.example/oauth/authorize", "/app", "/oauth/authorize/../../app", "/\\evil.example", null, ""]) assert.equal(safeReturnPath(bad), null, String(bad));
  });
});

describe("signing in from an agent", () => {
  it("sends a new person to sign-up only when sign-up is open and Google is set up", () => {
    assert.equal(signInDestination(true, true, false), "/signup");
    assert.equal(signInDestination(true, false, false), "/login");
    assert.equal(signInDestination(true, true, true), "/login");
    assert.equal(signInDestination(false, true, false), "/login");
  });
});

describe("texts", () => {
  it("the agent screens have the same keys in English, Portuguese and Spanish", () => {
    const english = keyPaths(en.mcpAuth).sort();
    assert.ok(english.length > 40);
    assert.deepEqual(keyPaths(ptBR.mcpAuth).sort(), english);
    assert.deepEqual(keyPaths(es.mcpAuth).sort(), english);
  });

  it("the MCP instructions tell a new person's agent the order of the first steps", () => {
    const order = ["Sign in", "Buy credits", "Connect Google", "Choose businesses", "use the tools"].map((step) => NEW_PERSON_STEPS.indexOf(step));
    assert.ok(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1]!)), String(order));
    assert.match(readFileSync(new URL("../account-api/mcp.ts", import.meta.url), "utf8"), /NEW_PERSON_STEPS/);
  });
});
