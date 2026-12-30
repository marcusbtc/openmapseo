import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { offeredScopes } from "@/platform/auth/agents/account-scopes";

import { MCP_INSTRUCTIONS, NEW_PERSON_STEPS } from "./instructions";
import { withOfflineScope } from "@/platform/auth/agents/agent-rules";
import { OFFLINE_SCOPE, requestedScopes, shownScopes, storedScopes } from "@/platform/auth/agents/oauth-scopes";
import { isLocalRedirect, redirectHost, redirectUriMatches, redirectUriProblem } from "@/platform/auth/agents/redirect-uri";
import { acceptedResources, canonicalResource, resourceAccepted } from "@/platform/auth/agents/resource";
import { answeredScope, parseRegistration } from "./registration";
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
    for (const bad of ["http://example.com/cb", "http://localhost.evil.com/cb", "ftp://x/cb", "file://x/cb", "javascript://x/%0aalert(1)", "data:text/html,x", "https://a.example/cb#frag", "https://user:pw@a.example/cb", "", 5]) assert.ok(redirectUriProblem(bad), String(bad));
  });

  it("allow the link of any app that has a host and a path, or a reverse-domain scheme and a path", () => {
    for (const link of ["cursor://anysphere.cursor-mcp/oauth/callback", "vscode://vscode.github-authentication/did-authenticate", "windsurf://codeium.windsurf/oauth/callback", "zed://mcp/oauth/callback", "com.example.app:/oauth?package=x"]) assert.equal(redirectUriProblem(link), null, link);
    for (const bad of ["cursor:callback", "cursor:///oauth/callback", "myapp://callback", "myapp:/callback", "com.example.app:callback"]) assert.ok(redirectUriProblem(bad), bad);
  });

  it("name the place the person goes back to, and mark the ones on the person's device", () => {
    assert.equal(redirectHost("https://agent.example/cb"), "agent.example");
    assert.equal(redirectHost("http://127.0.0.1:43123/cb"), "127.0.0.1:43123");
    assert.equal(redirectHost("windsurf://codeium.windsurf/cb"), "windsurf://codeium.windsurf");
    assert.equal(redirectHost("com.example.app:/oauth"), "com.example.app:");
    for (const local of ["http://localhost:1/cb", "windsurf://codeium.windsurf/cb", "com.example.app:/oauth"]) assert.ok(isLocalRedirect(local), local);
    assert.ok(!isLocalRedirect("https://agent.example/cb"));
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
    if (!("error" in ok)) assert.deepEqual([ok.metadata.client_name, ok.metadata.redirect_uris], ["Example Agent", [REDIRECTS[0]]]);
  });

  it("keep what the server supports from the metadata of a client and drop the rest", () => {
    const parsed = parseRegistration({
      redirect_uris: [REDIRECTS[0]],
      grant_types: ["authorization_code", "refresh_token", "urn:ietf:params:oauth:grant-type:device_code"],
      response_types: ["code", "code id_token"],
      scope: "openid profile email read",
      application_type: "web",
      contacts: [],
      logo_uri: "",
      policy_uri: null,
      skip_consent: true,
    });
    assert.deepEqual(parsed, {
      metadata: {
        client_name: "MCP client",
        redirect_uris: [REDIRECTS[0]],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: "read offline_access",
      },
    });
  });
});

const REDIRECTS = ["http://localhost:1/cb", "http://localhost:1/cb"];

describe("resource indicators", () => {
  it("accept this server's origin and MCP addresses, in any letter case and with a trailing slash", () => {
    const base = "https://oms.example";
    assert.deepEqual(acceptedResources(base), ["https://oms.example", "https://oms.example/api/account/mcp", "https://oms.example/api/account/mcp/directory"]);
    assert.equal(canonicalResource("HTTPS://OMS.EXAMPLE/api/account/mcp/"), "https://oms.example/api/account/mcp");
    assert.equal(resourceAccepted(base, "https://oms.example/api/account/mcp", "/api/account/mcp"), true);
    assert.equal(resourceAccepted(base, "https://other.example/api/account/mcp", "/api/account/mcp"), false);
    assert.equal(resourceAccepted(base, "https://oms.example/api/account/v1", "/api/account/mcp"), false);
    assert.equal(canonicalResource("https://oms.example/mcp#x"), null);
  });

  it("keep a token of one MCP address out of the other", () => {
    const base = "https://oms.example";
    const paths = ["/api/account/mcp", "/api/account/mcp/directory"] as const;
    for (const path of paths) for (const other of paths) assert.equal(resourceAccepted(base, `${base}${other}`, path), path === other, `${other} at ${path}`);
    for (const path of paths) assert.equal(resourceAccepted(base, base, path), true);
  });
});

describe("scopes", () => {
  it("map onto the key scopes", () => {
    assert.deepEqual(requestedScopes(undefined), ["read", "write", "run", "billing"]);
    assert.deepEqual(requestedScopes("offline_access"), ["read", "write", "run", "billing"]);
    assert.deepEqual(requestedScopes("run read"), ["read", "run"]);
    assert.equal(requestedScopes("admin"), null);
  });

  it("give the permission of another install only when the request names it", () => {
    const offered = offeredScopes(true);
    assert.deepEqual(requestedScopes("install offline_access", offered), ["install"]);
    assert.deepEqual(requestedScopes("install read", offered), ["read", "install"]);
    for (const unnamed of [undefined, "", "offline_access", "openid profile"]) assert.deepEqual(requestedScopes(unnamed, offered), ["read", "write", "run", "billing"]);
    assert.equal(withOfflineScope("install", offered), "install offline_access");
  });

  it("do not know the permission of another install on a server that answers none", () => {
    const offered = offeredScopes(false);
    assert.equal(requestedScopes("install", offered), null);
    assert.deepEqual(requestedScopes("install read", offered), ["read"]);
  });

  it("are answered to a new client without the permission of another install, unless its registration names it", () => {
    const kept = [...offeredScopes(true), OFFLINE_SCOPE].join(" ");
    for (const asked of [undefined, "read offline_access"]) assert.equal(answeredScope(kept, asked), "read write run billing offline_access");
    assert.equal(answeredScope(kept, "install offline_access"), "read write run billing install offline_access");
  });

  it("are shown whole and used only for what an account tool may do", () => {
    assert.deepEqual(shownScopes(["install", "run", "read", "admin"]), ["read", "run", "install"]);
    assert.deepEqual(storedScopes(["install", "run", "read", "admin"]), ["read", "run"]);
  });
});

describe("returning after sign-in", () => {
  it("only goes back to the consent screen or the Google connect start on this site", () => {
    assert.equal(safeReturnPath("/oauth/authorize?client_id=a&state=b"), "/oauth/authorize?client_id=a&state=b");
    assert.equal(safeReturnPath("/oauth/google?t=abc"), "/oauth/google?t=abc");
    assert.equal(safeReturnPath("/oauth/approval?id=abc"), "/oauth/approval?id=abc");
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
    const order = ["Sign in", "Connect Google", "Choose businesses", "use the tools"].map((step) => NEW_PERSON_STEPS.indexOf(step));
    assert.ok(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1]!)), String(order));
    assert.match(readFileSync(new URL("../account-api/agent-set/sets.ts", import.meta.url), "utf8"), /instructions: \(\) => MCP_INSTRUCTIONS/);
    assert.ok(MCP_INSTRUCTIONS.startsWith(NEW_PERSON_STEPS));
  });
});
