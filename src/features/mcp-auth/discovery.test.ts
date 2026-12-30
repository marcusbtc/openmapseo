import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { setTestEnvironment, stubNextRequest, TEST_BASE } from "@/platform/auth/test-support";

stubNextRequest();
setTestEnvironment();

const { authorizationServerMetadata, protectedResourceMetadata } = await import("@/platform/auth/agents/metadata");
const resourceRoute = await import("@/app/.well-known/oauth-protected-resource/[[...path]]/route");
const directoryRoute = await import("@/app/api/account/mcp/directory/route");
const serverRoute = await import("@/app/.well-known/oauth-authorization-server/[[...path]]/route");

type Json = Record<string, unknown>;

const base = TEST_BASE;
const mcpUrl = `${base}/api/account/mcp`;
const issuer = `${base}/api/auth`;

describe("discovery documents", () => {
  it("the protected resource metadata names the MCP endpoint and Better Auth as its authorization server", async () => {
    const suffixed = await resourceRoute.GET(new Request(`${base}/.well-known/oauth-protected-resource/api/account/mcp`), { params: Promise.resolve({ path: ["api", "account", "mcp"] }) });
    const document = (await suffixed.json()) as Json;
    assert.equal(document.resource, mcpUrl);
    assert.deepEqual(document.authorization_servers, [issuer]);
    assert.deepEqual(document.scopes_supported, ["read", "write", "run", "billing", "offline_access"]);
    const rootDocument = (await (await resourceRoute.GET(new Request(`${base}/.well-known/oauth-protected-resource`), { params: Promise.resolve({}) })).json()) as Json;
    assert.equal(rootDocument.resource, base);
    const other = await resourceRoute.GET(new Request(`${base}/.well-known/oauth-protected-resource/other`), { params: Promise.resolve({ path: ["other"] }) });
    assert.equal(other.status, 404);
    assert.deepEqual(protectedResourceMetadata(base, mcpUrl), document);
  });

  it("the address for the directories of AI apps names itself, in the metadata and in the sign-in challenge, without the billing scope", async () => {
    const path = "/api/account/mcp/directory";
    const metadataUrl = `${base}/.well-known/oauth-protected-resource${path}`;
    const document = (await (await resourceRoute.GET(new Request(metadataUrl), { params: Promise.resolve({ path: path.slice(1).split("/") }) })).json()) as Json;
    assert.equal(document.resource, `${base}${path}`);
    assert.deepEqual(document.scopes_supported, ["read", "write", "run", "offline_access"]);
    const refused = await directoryRoute.POST(new Request(`${base}${path}`, { method: "POST", body: "{}" }));
    assert.equal(refused.status, 401);
    assert.equal(refused.headers.get("www-authenticate"), `Bearer resource_metadata="${metadataUrl}", scope="read write run offline_access"`);
  });

  it("the authorization server metadata keeps the public /oauth URLs and offers code with S256 PKCE, refresh, registration and revocation", async () => {
    for (const path of [[], ["api", "auth"]]) {
      const document = (await (await serverRoute.GET(new Request(`${base}/.well-known/oauth-authorization-server`), { params: Promise.resolve({ path }) })).json()) as Json;
      assert.equal(document.issuer, issuer);
      assert.equal(document.authorization_endpoint, `${base}/oauth/authorize`);
      assert.equal(document.token_endpoint, `${base}/oauth/token`);
      assert.equal(document.registration_endpoint, `${base}/oauth/register`);
      assert.equal(document.revocation_endpoint, `${base}/oauth/revoke`);
      assert.deepEqual(document.code_challenge_methods_supported, ["S256"]);
      assert.deepEqual(document.grant_types_supported, ["authorization_code", "refresh_token"]);
      assert.deepEqual(document.token_endpoint_auth_methods_supported, ["none", "client_secret_post", "client_secret_basic"]);
      assert.equal(document.authorization_response_iss_parameter_supported, true);
      assert.deepEqual(authorizationServerMetadata(base), document);
    }
  });
});
