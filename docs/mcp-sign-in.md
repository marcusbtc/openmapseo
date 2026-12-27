# Signing in from an MCP client

An MCP client that follows the MCP authorization spec can connect to `https://openmapseo.com/api/account/mcp` with no key. The client opens the Open Map SEO sign-in in the browser, the person signs up or signs in with Google or with a code sent by email, approves the agent, and the client receives a token. An account key from **Connections → API and MCP** keeps working as before.

`https://openmapseo.com/openmapseo.md` has the setup steps for each AI app and the usage rules. The home page and the MCP feature page copy a prompt that points to it. The text comes from `SKILL.md` and `connect-clients.md` in `src/features/integrations/agent-skill/`. `node scripts/check-agent-install.mjs <address of openmapseo.md>` reads that file and walks the steps below as a new client, up to the sign-in page.

## What the client does

1. It calls the MCP endpoint without a token and gets `401` with `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/api/account/mcp", scope="read write run billing offline_access"`.
2. It reads the protected resource metadata (RFC 9728), then the authorization server metadata at `/.well-known/oauth-authorization-server` (RFC 8414). The authorization server is Better Auth; its issuer is `APP_URL` + `/api/auth`, and the metadata is also served at `/.well-known/oauth-authorization-server/api/auth`. The endpoints in it are the public `/oauth/*` addresses below.
3. It registers itself at `/oauth/register` (RFC 7591). A client that does not name a `token_endpoint_auth_method` is public (`none`) and gets no secret; one that asks for `client_secret_post` or `client_secret_basic` gets a secret and uses it at `/oauth/token`. The server keeps the grant types and response types it supports and ignores the others, and ignores metadata it does not use, but `authorization_code` and `code` must be among them. Redirect URIs must use `https`, `http` on `localhost`, `127.0.0.1` or `[::1]` (any port), or an app link: any scheme that is not reserved, with a host and a path (`cursor://anysphere.cursor-mcp/oauth/callback`), or a reverse-domain scheme with a path (`com.example.app:/oauth`).
4. It opens `/oauth/authorize` with `response_type=code`, PKCE (`code_challenge_method=S256`), `state`, `scope` and `resource`. A person who is not signed in goes through `/oauth/sign-in` to the sign-up page (or sign-in), continues with Google or with a code sent by email, and comes back to `/oauth/authorize`, which shows the consent screen at `/oauth/consent`. The consent screen shows the client name, where it sends the person back, and what the agent will be able to do. For a loopback address or an app link, it also warns the person to cancel if they did not just start the agent. The answer carries `code`, `state` and `iss` (RFC 9207).
5. It exchanges the code at `/oauth/token` with the `code_verifier`. Access tokens last one hour; refresh tokens last 30 days and change on every use.
6. It calls the MCP endpoint with `Authorization: Bearer <access token>`.

## Endpoints

| Path | Use |
| --- | --- |
| `/.well-known/oauth-protected-resource` and `/.well-known/oauth-protected-resource/api/account/mcp` | Protected resource metadata |
| `/.well-known/oauth-authorization-server` | Authorization server metadata |
| `/oauth/register` | Dynamic client registration |
| `/oauth/authorize` | Sign-in and consent (the consent screen is `/oauth/consent`) |
| `/oauth/token` | `authorization_code` with PKCE, and `refresh_token` |
| `/oauth/revoke` | Token revocation (RFC 7009), with `client_id`. An unknown token answers 200 |

`/oauth/register` accepts 300 registrations per hour per address, `/oauth/token` and `/oauth/revoke` 600 calls per minute, and `/oauth/authorize` 30 views per minute. Chat apps register and refresh for all their users from a few shared addresses, so the first two are high; a person opens `/oauth/authorize` from their own browser.

## Scopes

The OAuth scopes are the account key scopes: `read`, `write`, `run` and `billing`. A request without a scope gets all four. No tool of an install uses `billing`: openmapseo.com has the tools that buy credits, and the name stays so that older keys and agents keep working. The server adds `offline_access` to every request, so refresh tokens are always issued and keep working after the person signs out of the browser.

openmapseo.com offers one more, `install`, for an Open Map SEO on its own server that uses the data and the AI of openmapseo.com (see [`architecture.md`](architecture.md#an-openmapseocom-account-instead-of-own-keys)). It never comes by default: the request must name it, and the consent screen says that the install will spend the credits of the account. It opens no tool here.

## Tokens and people

- Only hashes of tokens are stored; access tokens start with `omsat_` and refresh tokens with `omsrt_`. Codes are single-use and last five minutes. A refresh token works once: the answer carries the next one.
- A token is issued for `…/api/account/mcp` (or the site address) and is refused anywhere else.
- A token acts as the person who approved it, inside their account, like an account key that person created. Only an owner or a manager may approve an agent. If the person leaves the account or loses that role, the token stops working, and so do the account keys that person created.
- On openmapseo.com, an account that has not paid yet reaches only the actions that let it buy. Every action opens with the same token after the first payment. An install locks no account.
- The agents a person approved are listed under **Connections → API and MCP → Connected agents**. The person who approved one, or an account owner, can disconnect it there.

## Connecting Google from the agent

`connect_google_business` returns a link (and a QR code of it) for a person to open in a browser. It works for one hour and only for a person of the same account. The link starts the usual Google connection and ends on a page that says the person can go back to the agent. `get_google_connection` says whether Google is connected, how many businesses Google listed, which are in use, and the page where a person picks them.

The MCP server instructions tell the agent the order for a new person: sign in, connect Google, choose businesses, then use the tools. On openmapseo.com they also say how to [buy credits](https://openmapseo.com/docs/buy-credits) when the account is locked.
