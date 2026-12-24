# Account API and MCP

Every action of the signed-in app that a key can reach, over two transports that share one list:

- REST: `https://openmapseo.com/api/account/v1`. `GET` actions read their input from the query string, `POST` actions from a JSON body. Path fields such as `{id}` go in the address.
- MCP: `https://openmapseo.com/api/account/mcp`, JSON-RPC over HTTP `POST` with `Accept: application/json, text/event-stream`. Each action is a tool with the same name, the same input and the same answer. `tools/list` carries an `inputSchema` and an `outputSchema` for each tool, and `tools/call` returns the answer in `structuredContent` and as compact JSON text. To keep `tools/list` short, its `inputSchema` leaves out `minLength`, any `maxLength` under 500 and `additionalProperties: false`; the server still enforces them and answers `400 invalid_params`. `tools/list` lists only the tools the key's scopes allow, so a key without `write` sees no `write` tool; calling a tool left out answers `403 missing_scope`.

In a client that supports MCP Apps, a call to a grid, competitor, review or post tool also shows a card in the conversation. The tool names its card in `_meta.ui.resourceUri`, and `resources/list` and `resources/read` serve the cards as `text/html;profile=mcp-app`. A card shows only what the tool answered. Other clients ignore the field and get the same text and `structuredContent`.

Every key and every listed value in an answer is in English. The fields of each answer are in the Returns table of its action.

A field the action does not list is refused with `400 invalid_params` and the message names it, on REST and on MCP. A missing or invalid field answers `400 invalid_params` with one sentence that names the field and what it expects, the same on REST and on MCP, such as `keyword is required and must be a string.`, `size must be at most 15.` or `level must be one of "standard", "premium" or "ultra".` A `POST` action that needs no input accepts an empty body. A known route called with the wrong method answers `405 method_not_allowed` with an `Allow` header.

On a self-hosted install, use your own domain instead of `openmapseo.com`.

## Keys and scopes

Create a key in the app under **Connections → API and MCP**. It starts with `oms_`, is shown once, and reaches only its own account. Send it as `Authorization: Bearer oms_...`. Only an owner or a manager can create keys. A key acts with the rights of the person who created it, inside the scopes it was given, and never more: an action that says *owner key only* needs a key whose creator is still an owner of the account, and *owner or manager key only* needs an owner or a manager. A key that was not created in the app has no creator and cannot use those actions; a key whose creator may no longer change the account cannot change it either.

| Scope | What it allows |
| --- | --- |
| `read` | Read stored data and read live data from the connected Google account. Spends nothing and changes nothing. |
| `write` | Change what is stored in the account without spending credits and without changing anything on Google: drafts, approvals, the post calendar, products, services, reports, alert settings. Also the two free reads that fetch from outside: `sync_reviews` (reads from Google) and `run_site_audit` (reads the profile's website). Alert emails that the account has turned on are still charged, one price per address. |
| `run` | Anything that spends credits or changes what the public sees on Google, including schedules that spend credits later. |
| `billing` | Create a checkout link for a monthly plan or a pay-as-you-go amount, read the monthly plan and cancel it. |

`get_account` works with any key and lists the actions that key can reach. MCP `tools/list` lists the same actions: only the tools the key's scopes allow.

## Profiles

An action that works on a profile takes an optional `profile_id`. Omit it for the account's main profile; `list_profiles` has the ids and marks the main one, and `set_main_profile` changes it, the same way as **Make main** in Locations. The business a person opens in the app is their own choice and changes nothing here. A `profile_id` that is not in the account answers `404 no_profile`.

Actions that read from or write to Google work on the one Google business the connection follows, which is the main profile when it is linked to Google. They take `profile_id` as a safety check: a profile that is not that business answers `409 other_business` instead of reaching another business; call `set_main_profile` first. The Google listing, services and performance actions are different: they go to the Google business linked to the profile, and a profile with no Google link answers `409 no_google_link`. The post calendar belongs to the account, and the product and service lists are those of the main profile, so those actions take no `profile_id`.

Reviews of every connected profile live in one list: `sync_reviews` and `list_reviews` with `all_profiles` fetch and read it, each review names its profile, and `draft_review_replies_bulk` and `approve_review_replies_bulk` draft and publish many replies at once, each to its own profile. `schedule_post` and `publish_google_post` take `profile_ids` to publish one post to several connected profiles.

## Buy credits from an agent

A new account opens after its first payment, a monthly plan or pay as you go, and an agent can do the whole purchase:

1. The owner creates a key on the activation page the app shows before the first purchase (or later under **Connections → API and MCP**) and gives it to the agent.
2. `get_account` answers `locked: true` and lists the next steps. Until the first purchase the key reaches only `get_account`, `list_credit_packs`, `create_checkout`, `get_checkout` and `get_credits`; every other action answers `402 payment_required`.
3. `list_credit_packs` has the monthly plans and the pay-as-you-go rule. `create_checkout` with a `plan_id` or an `amount_usd` returns the Stripe payment link, a QR code of it (`qrSvg`, and `qrPngDataUrl`, which MCP also sends as an image), the total with the processing fee and when the link expires.
4. A person opens the link or scans the QR code and pays. The agent never sees card details.
5. `get_checkout` with the `sessionId` answers `open`, `paid` or `expired`, the credits added and the balance. Send `wait_seconds` (up to 30) to wait for the payment instead of polling.
6. Once it is paid, the same key reaches every action its scopes allow. No new key is needed.
7. A monthly plan adds its credits on every paid month, and they add up. `get_subscription` has its status and the end of the paid month; `cancel_subscription` stops it at the end of that month, and credits already added stay. A person can also change the card or cancel in **Manage subscription** in the app.

## Paying once

Every action that spends credits or creates something accepts `idempotency_key` (8 to 64 letters, digits, `_` or `-`). Send the same value again to retry a call without paying or creating twice. Each action says which of the two forms it uses: actions that charge answer a repeated key with `creditsCharged: 0` and `repeated: true`; the others return the first answer again. A key that is still running answers `409 in_progress`, a call that failed leaves its key free for the retry, and a key is remembered for at least 30 days. Prices are in credits; `get_credits` has the balance and the full price list. When a read fails, its credits come back.

## Prices

The costs written in the action descriptions, here and in MCP `tools/list`, are regular prices. A launch discount may lower them for a while. `get_credits` is the source of the price in force: `prices` has it, `regularPrices` has the regular price and `discount` the percent and the last day, or `null` when no discount runs. An action that charges says what it took in `creditsCharged`.

## Rank grid metrics

`get_grid`, `list_grids` and the `lastRun` of `list_campaigns` answer three named metrics next to `nearbyAverage` and `top3Percent`. `depth` is how many ranks each pin searched: 20 at the standard and premium levels, 100 at ultra.

| Field | Name | How it is counted |
| --- | --- | --- |
| `arp` | Average rank position | Average rank over the pins where the business ranks within `depth`. `null` when it ranks at no pin. |
| `atrp` | Average total rank position | Average rank over every pin, where a pin outside `depth` counts as `depth` + 1: 21 at standard and premium, 101 at ultra. |
| `solv` | Share of local voice | Share of the pins where the business is in the top 3, 0 to 100. |

Grids saved before these fields existed get them computed from their stored pins. `run_grid`, `create_campaign` and `update_campaign` take an optional `center` to lay the pins around another point within 50 km of the business; `get_grid` and `list_grids` return it as `gridCenter`, and `center` stays the business.

## Webhooks, Slack and Discord

`create_webhook` adds a destination for the alerts the account already raises. Events: `review.new`, `rank.changed`, `profile.changed`, `run.finished` (a campaign run ended), `balance.low` and `post.failed`; `test_webhook` sends `test`. A `webhook` destination gets a `POST` with the JSON `{ "id", "event", "createdAt", "data": { "title", "lines", "link", "profileId", "data" } }` and these headers:

| Header | Meaning |
| --- | --- |
| `X-OpenMapSEO-Event` | The event name. |
| `X-OpenMapSEO-Delivery` | The delivery id, the same as `id` in the body. A retry keeps it, so use it to drop repeats. |
| `X-OpenMapSEO-Signature` | `t=<unix time>,v1=<hex>`, where `v1` is HMAC-SHA256 of `<t>.<raw body>` with the secret `create_webhook` returned. Compare it in constant time and refuse a `t` older than 5 minutes. |

Slack and Discord destinations take an incoming-webhook address and get a formatted message instead. A delivery that does not get a 2xx answer within 10 seconds is retried after 1, 5 and 30 minutes, 2 and 12 hours, then marked failed; `list_webhook_deliveries` has the log. Addresses must be https; an address whose host resolves to a private, loopback or link-local network is refused when it is saved and again before every delivery, and redirects are not followed.

## Client panels

A client groups locations of the account under one name. `create_client` with `share: true`, or `create_client_link`, makes a read-only page at `/panel/<token>`: a long random address that shows every location of that client with its latest rank grid metrics (ARP, ATRP, SoLV), health score, rating, review count and a link to its last monthly report, under the agency brand. It shows no prices and no edit buttons, is not indexed, and reads the data live each time it opens. `revoke_client_link` turns the address off for good; a new link gets a new address. Only an owner or a manager key may manage clients.

## Insights history and search term trends

Every daily figure that `get_profile_insights` reads from Google is stored, and a daily job reads the rest for each connected business, with one month of search terms per call. `get_profile_insights` takes 30 days or 3, 6, 12 and 18 months (`days` 90, 180, 365, 545) and fills the days Google no longer keeps from the stored history; `history` says where it starts. `get_insights_history` returns the stored months, and both return `searchTermTrends`: the terms that rose or fell most over the last 3 full months against the 3 before.

## Scheduled AI visibility checks

`save_ai_visibility_schedule` asks the same searches weekly or monthly for a profile, at the price of `run_ai_overview` per run, and answers `creditsPerRun` and `creditsPerMonth`. A run the balance does not cover is skipped and recorded as `balance`. Pause, resume, run now and delete work like campaigns; `history` lists each run with the share of answers that named the business and the change from the run before.

## Errors

REST answers with `{ "error": { "code", "message" } }` and an HTTP status. An MCP `tools/call` that fails answers with `isError: true`, a text block `code: message` and `_meta.error: { "code", "status", "message" }`, with the same code and status REST uses, so a client can branch on `code` on both. It carries no `structuredContent`, because MCP clients check `structuredContent` against the tool's output schema. Every `429` carries a `Retry-After` header in seconds on REST and `retryAfterSeconds` in `_meta.error` on MCP.

Every REST answer to a valid key, a success or an error, carries the rate-limit headers, so a client can slow down before it gets a `429`:

| Header | Meaning |
| --- | --- |
| `X-RateLimit-Limit` | Calls allowed per minute for this key: 60. |
| `X-RateLimit-Remaining` | Calls left in the current minute. |
| `X-RateLimit-Reset` | Seconds until the current minute ends and the count starts again. |

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | `invalid_params`, `invalid_json` | The input is not valid, or it has a field the action does not accept. The message names the field. |
| 401 | `invalid_key` | The key is missing, wrong or revoked. |
| 402 | `insufficient_credits`, `payment_required` | Not enough credits; the message has the balance and the price. Or, on a server that sells credits, the account has not paid for the first time yet: until it does, every action answers `payment_required` except `get_account`, `list_credit_packs`, `create_checkout`, `get_checkout` and `get_credits`. |
| 403 | `missing_scope`, `owner_only`, `manager_only`, `forbidden`, `google_forbidden` | The key lacks the scope of the action, the person who created the key lacks the role, or the account or the connected Google account may not do this. |
| 404 | `not_found`, `no_profile`, `route_not_found`, `unknown_pack`, `unknown_competitor`, `no_subscription` | The item, the profile or the route does not exist in this account. |
| 405 | `method_not_allowed` | The route exists with another method. The `Allow` header names it. |
| 409 | `wrong_phase`, `duplicate`, `in_progress`, `confirmation_failed`, `already_charged`, `list_full`, `unreadable`, `nothing_changed`, `other_business`, `no_google_link`, `no_recipients`, `already_member`, `email_in_use`, `last_owner`, `own_user`, `already_subscribed` | The step does not fit the current state. |
| 422 | `no_website`, `no_city`, `no_location`, `no_category`, `no_place_id`, `no_name`, `no_results`, `site_not_allowed`, `profile_mismatch`, `not_editable`, `google_rejected`, `unreadable_image`, `failed` | The profile lacks what the read needs, the read found nothing, or Google refused the content. |
| 429 | `rate_limited`, `daily_limit`, `too_soon`, `google_rate_limited` | 60 calls per minute per key (on MCP only `tools/call` counts); some actions have their own limit. Wait for `Retry-After`. |
| 500 | `internal` | Something failed on the server. |
| 502 | `provider_failed`, `google_unavailable`, `ai_failed`, `site_unreachable`, `email_failed` | An upstream service failed. No credit was spent. |
| 503 | `not_configured`, `google_not_connected`, `google_api_off`, `billing_off`, `email_off` | The server has no data provider for this read, Google Business Profile is not connected, the server does not sell credits, or it has no email provider. |
| 504 | `provider_timeout` | The data provider took too long. No credit was spent. |

Outside `tools/call`, MCP uses JSON-RPC errors: `-32602` for an unknown tool, `-32002` for an unknown resource, `-32601` for a method the server does not have, `-32700` with HTTP 400 for a body that is not JSON, and `-32001` with HTTP 401 for a missing or wrong key.

## App only

Every function of the app has an action, except these, which need a person in a browser on purpose. A test fails when a new server action has no action and is not on this list.

- Signing in with Google and signing out. connect_google_business returns the link for the Google Business connection itself.
- Creating an API key, so a leaked key cannot make more. A key can list keys and revoke one, including itself.
- Approving or declining an agent that signs in (OAuth consent). list_connected_agents and revoke_connected_agent manage the agents already approved.
- A person's email address, password and photo. get_my_profile and update_my_profile cover the name and email alerts.
- Deleting the account.
- Switching to another client account. A key reaches one account.
- Server administrator settings.

## MCP example

```bash
curl -X POST https://openmapseo.com/api/account/mcp \
  -H "Authorization: Bearer $OMS_KEY" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_credits","arguments":{}}}'
```

## Actions

221 actions.

| Action | Scope | Method | Path |
| --- | --- | --- | --- |
| [`get_account`](#get_account) | `any` | GET | `/` |
| [`list_profiles`](#list_profiles) | `read` | GET | `/profiles` |
| [`connect_google_business`](#connect_google_business) | `write` | POST | `/connections/google/connect` |
| [`get_google_connection`](#get_google_connection) | `read` | GET | `/connections/google` |
| [`get_profile`](#get_profile) | `read` | GET | `/profiles/{id}` |
| [`list_locations`](#list_locations) | `read` | GET | `/locations` |
| [`get_overview`](#get_overview) | `read` | GET | `/overview` |
| [`get_google_listing`](#get_google_listing) | `read` | GET | `/google-listing` |
| [`get_profile_insights`](#get_profile_insights) | `read` | GET | `/insights` |
| [`get_search_console`](#get_search_console) | `read` | GET | `/search-console` |
| [`list_connections`](#list_connections) | `read` | GET | `/connections` |
| [`get_review_card`](#get_review_card) | `read` | GET | `/review-card` |
| [`get_insights_history`](#get_insights_history) | `read` | GET | `/insights/history` |
| [`get_credits`](#get_credits) | `read` | GET | `/credits` |
| [`list_credit_movements`](#list_credit_movements) | `read` | GET | `/credit-movements` |
| [`list_credit_packs`](#list_credit_packs) | `read` | GET | `/credit-packs` |
| [`create_checkout`](#create_checkout) | `billing` | POST | `/checkouts` |
| [`get_subscription`](#get_subscription) | `billing` | GET | `/subscription` |
| [`cancel_subscription`](#cancel_subscription) | `billing` | POST | `/subscription/cancel` |
| [`list_grids`](#list_grids) | `read` | GET | `/grids` |
| [`get_grid`](#get_grid) | `read` | GET | `/grids/{id}` |
| [`get_grid_link`](#get_grid_link) | `read` | GET | `/grids/{id}/link` |
| [`create_grid_link`](#create_grid_link) | `write` | POST | `/grids/{id}/link` |
| [`revoke_grid_link`](#revoke_grid_link) | `write` | POST | `/grids/{id}/link/revoke` |
| [`run_grid`](#run_grid) | `run` | POST | `/grids` |
| [`get_health`](#get_health) | `read` | GET | `/health` |
| [`run_health`](#run_health) | `run` | POST | `/health` |
| [`get_competitors`](#get_competitors) | `read` | GET | `/competitors` |
| [`run_competitors`](#run_competitors) | `run` | POST | `/competitors` |
| [`get_citations`](#get_citations) | `read` | GET | `/citations` |
| [`run_citations`](#run_citations) | `run` | POST | `/citations` |
| [`list_lead_searches`](#list_lead_searches) | `read` | GET | `/lead-searches` |
| [`get_lead_search`](#get_lead_search) | `read` | GET | `/lead-searches/{id}` |
| [`run_lead_search`](#run_lead_search) | `run` | POST | `/lead-searches` |
| [`find_grid_center`](#find_grid_center) | `read` | GET | `/grid-center` |
| [`list_campaigns`](#list_campaigns) | `read` | GET | `/campaigns` |
| [`create_campaign`](#create_campaign) | `run` | POST | `/campaigns` |
| [`update_campaign`](#update_campaign) | `run` | POST | `/campaigns/{id}` |
| [`pause_campaign`](#pause_campaign) | `write` | POST | `/campaigns/{id}/pause` |
| [`resume_campaign`](#resume_campaign) | `run` | POST | `/campaigns/{id}/resume` |
| [`delete_campaign`](#delete_campaign) | `write` | POST | `/campaigns/{id}/delete` |
| [`run_campaign_now`](#run_campaign_now) | `run` | POST | `/campaigns/{id}/run` |
| [`list_keywords`](#list_keywords) | `read` | GET | `/keywords` |
| [`research_keywords`](#research_keywords) | `run` | POST | `/keywords/research` |
| [`get_rankings`](#get_rankings) | `read` | GET | `/rankings` |
| [`run_rankings`](#run_rankings) | `run` | POST | `/rankings` |
| [`get_ai_overview`](#get_ai_overview) | `read` | GET | `/ai-overview` |
| [`run_ai_overview`](#run_ai_overview) | `run` | POST | `/ai-overview` |
| [`get_domain`](#get_domain) | `read` | GET | `/domain` |
| [`run_domain_analysis`](#run_domain_analysis) | `run` | POST | `/domain` |
| [`get_keyword_gap`](#get_keyword_gap) | `read` | GET | `/keyword-gap` |
| [`run_keyword_gap`](#run_keyword_gap) | `run` | POST | `/keyword-gap` |
| [`list_ai_visibility_schedules`](#list_ai_visibility_schedules) | `read` | GET | `/ai-overview/schedules` |
| [`save_ai_visibility_schedule`](#save_ai_visibility_schedule) | `run` | POST | `/ai-overview/schedules` |
| [`pause_ai_visibility_schedule`](#pause_ai_visibility_schedule) | `write` | POST | `/ai-overview/schedules/pause` |
| [`resume_ai_visibility_schedule`](#resume_ai_visibility_schedule) | `run` | POST | `/ai-overview/schedules/resume` |
| [`run_ai_visibility_schedule_now`](#run_ai_visibility_schedule_now) | `run` | POST | `/ai-overview/schedules/run` |
| [`delete_ai_visibility_schedule`](#delete_ai_visibility_schedule) | `write` | POST | `/ai-overview/schedules/delete` |
| [`run_ai_grid`](#run_ai_grid) | `run` | POST | `/ai-grid` |
| [`list_ai_grids`](#list_ai_grids) | `read` | GET | `/ai-grid` |
| [`get_ai_grid`](#get_ai_grid) | `read` | GET | `/ai-grid/read` |
| [`get_ai_prompts`](#get_ai_prompts) | `read` | GET | `/ai-prompts` |
| [`save_ai_prompts`](#save_ai_prompts) | `write` | POST | `/ai-prompts` |
| [`research_ai_prompts`](#research_ai_prompts) | `run` | POST | `/ai-prompts/research` |
| [`list_analyses`](#list_analyses) | `read` | GET | `/analyses` |
| [`get_analysis`](#get_analysis) | `read` | GET | `/analyses/{id}` |
| [`run_analysis`](#run_analysis) | `run` | POST | `/analyses` |
| [`run_pre_analysis`](#run_pre_analysis) | `run` | POST | `/pre-analyses` |
| [`find_business`](#find_business) | `run` | POST | `/businesses/find` |
| [`get_site_audit`](#get_site_audit) | `read` | GET | `/site-audit` |
| [`run_site_audit`](#run_site_audit) | `write` | POST | `/site-audit` |
| [`run_site_crawl`](#run_site_crawl) | `write` | POST | `/site-crawls` |
| [`list_site_crawls`](#list_site_crawls) | `read` | GET | `/site-crawls` |
| [`get_site_crawl`](#get_site_crawl) | `read` | GET | `/site-crawls/{id}` |
| [`export_site_crawl_csv`](#export_site_crawl_csv) | `read` | GET | `/site-crawls/{id}/csv` |
| [`get_citation_tracker`](#get_citation_tracker) | `read` | GET | `/citation-tracker` |
| [`update_citation_listing`](#update_citation_listing) | `write` | POST | `/citation-tracker/listing` |
| [`add_citation_directory`](#add_citation_directory) | `write` | POST | `/citation-tracker/directories` |
| [`remove_citation_directory`](#remove_citation_directory) | `write` | POST | `/citation-tracker/directories/remove` |
| [`check_citation_listing`](#check_citation_listing) | `write` | POST | `/citation-tracker/check` |
| [`export_citation_tracker_csv`](#export_citation_tracker_csv) | `read` | GET | `/citation-tracker/csv` |
| [`get_data_feed`](#get_data_feed) | `read` | GET | `/data-feed` |
| [`revoke_data_feed_token`](#revoke_data_feed_token) | `write` | POST | `/data-feed/revoke` |
| [`get_data_feed_table`](#get_data_feed_table) | `read` | GET | `/data-feed/{table}` |
| [`list_reviews`](#list_reviews) | `read` | GET | `/reviews` |
| [`get_review`](#get_review) | `read` | GET | `/reviews/detail` |
| [`sync_reviews`](#sync_reviews) | `write` | POST | `/reviews/sync` |
| [`get_review_auto_sync`](#get_review_auto_sync) | `read` | GET | `/reviews/auto-sync` |
| [`set_review_auto_sync`](#set_review_auto_sync) | `write` | POST | `/reviews/auto-sync` |
| [`draft_review_reply`](#draft_review_reply) | `run` | POST | `/reviews/draft` |
| [`approve_review_reply`](#approve_review_reply) | `write` | POST | `/reviews/approve` |
| [`reject_review_reply`](#reject_review_reply) | `write` | POST | `/reviews/reject` |
| [`publish_review_reply`](#publish_review_reply) | `run` | POST | `/reviews/publish` |
| [`draft_review_replies_bulk`](#draft_review_replies_bulk) | `run` | POST | `/reviews/draft-bulk` |
| [`approve_review_replies_bulk`](#approve_review_replies_bulk) | `run` | POST | `/reviews/approve-bulk` |
| [`discard_review_replies_bulk`](#discard_review_replies_bulk) | `write` | POST | `/reviews/discard-bulk` |
| [`get_review_auto_reply`](#get_review_auto_reply) | `read` | GET | `/reviews/auto-reply` |
| [`set_review_auto_reply`](#set_review_auto_reply) | `run` | POST | `/reviews/auto-reply` |
| [`get_review_themes`](#get_review_themes) | `read` | GET | `/review-themes` |
| [`run_review_themes`](#run_review_themes) | `run` | POST | `/review-themes` |
| [`run_competitor_review_themes`](#run_competitor_review_themes) | `run` | POST | `/review-themes/competitors` |
| [`list_posts`](#list_posts) | `read` | GET | `/posts` |
| [`get_post`](#get_post) | `read` | GET | `/posts/{id}` |
| [`create_post_draft`](#create_post_draft) | `write` | POST | `/posts` |
| [`write_post_draft`](#write_post_draft) | `run` | POST | `/posts/write` |
| [`fill_post_month`](#fill_post_month) | `run` | POST | `/posts/fill-month` |
| [`generate_post_image`](#generate_post_image) | `run` | POST | `/posts/images` |
| [`update_post_draft`](#update_post_draft) | `write` | POST | `/posts/{id}` |
| [`schedule_post`](#schedule_post) | `run` | POST | `/posts/{id}/schedule` |
| [`cancel_scheduled_post`](#cancel_scheduled_post) | `write` | POST | `/posts/{id}/cancel-schedule` |
| [`approve_post`](#approve_post) | `write` | POST | `/posts/{id}/approve` |
| [`reopen_post`](#reopen_post) | `write` | POST | `/posts/{id}/reopen` |
| [`delete_post`](#delete_post) | `write` | POST | `/posts/{id}/delete` |
| [`list_google_posts`](#list_google_posts) | `read` | GET | `/google-posts` |
| [`publish_google_post`](#publish_google_post) | `run` | POST | `/google-posts` |
| [`list_profile_photos`](#list_profile_photos) | `read` | GET | `/profile-photos` |
| [`list_reports`](#list_reports) | `read` | GET | `/reports` |
| [`build_report`](#build_report) | `write` | POST | `/reports` |
| [`get_report_link`](#get_report_link) | `read` | GET | `/reports/{id}/link` |
| [`set_report_password`](#set_report_password) | `write` | POST | `/reports/{id}/password` |
| [`clear_report_password`](#clear_report_password) | `write` | POST | `/reports/{id}/password/clear` |
| [`list_alerts`](#list_alerts) | `read` | GET | `/alerts` |
| [`get_alert_settings`](#get_alert_settings) | `read` | GET | `/alerts/settings` |
| [`update_alert_settings`](#update_alert_settings) | `write` | POST | `/alerts/settings` |
| [`mark_alerts_read`](#mark_alerts_read) | `write` | POST | `/alerts/read` |
| [`list_tracking_schedules`](#list_tracking_schedules) | `read` | GET | `/tracking` |
| [`set_tracking_schedule`](#set_tracking_schedule) | `run` | POST | `/tracking` |
| [`list_clients`](#list_clients) | `read` | GET | `/clients` |
| [`create_client`](#create_client) | `write` | POST | `/clients` |
| [`update_client`](#update_client) | `write` | POST | `/clients/{id}` |
| [`create_client_link`](#create_client_link) | `write` | POST | `/clients/{id}/link` |
| [`revoke_client_link`](#revoke_client_link) | `write` | POST | `/clients/{id}/revoke` |
| [`delete_client`](#delete_client) | `write` | POST | `/clients/{id}/delete` |
| [`list_products`](#list_products) | `read` | GET | `/products` |
| [`save_product`](#save_product) | `write` | POST | `/products` |
| [`delete_product`](#delete_product) | `write` | POST | `/products/{id}/delete` |
| [`list_services`](#list_services) | `read` | GET | `/services` |
| [`save_service`](#save_service) | `write` | POST | `/services` |
| [`delete_service`](#delete_service) | `write` | POST | `/services/{id}/delete` |
| [`list_team_members`](#list_team_members) | `read` | GET | `/team` |
| [`get_brand`](#get_brand) | `read` | GET | `/brand` |
| [`set_main_profile`](#set_main_profile) | `write` | POST | `/profiles/{id}/main` |
| [`connect_profile`](#connect_profile) | `run` | POST | `/profiles` |
| [`get_extension_code`](#get_extension_code) | `write` | POST | `/extension/code` |
| [`send_bug_report`](#send_bug_report) | `write` | POST | `/bug-reports` |
| [`get_checkout`](#get_checkout) | `read` | GET | `/checkouts/{id}` |
| [`export_lead_search_csv`](#export_lead_search_csv) | `read` | GET | `/lead-searches/{id}/csv` |
| [`export_locations_csv`](#export_locations_csv) | `read` | GET | `/locations/csv` |
| [`get_starter_plan`](#get_starter_plan) | `read` | GET | `/starter-plan` |
| [`save_starter_plan`](#save_starter_plan) | `write` | POST | `/starter-plan` |
| [`preview_google_listing`](#preview_google_listing) | `run` | POST | `/google-listing/preview` |
| [`save_google_listing`](#save_google_listing) | `run` | POST | `/google-listing` |
| [`import_google_services`](#import_google_services) | `write` | POST | `/services/import` |
| [`preview_google_services`](#preview_google_services) | `run` | POST | `/services/google/preview` |
| [`send_google_services`](#send_google_services) | `run` | POST | `/services/google` |
| [`list_protection`](#list_protection) | `read` | GET | `/protection` |
| [`enable_protection`](#enable_protection) | `run` | POST | `/protection/enable` |
| [`disable_protection`](#disable_protection) | `write` | POST | `/protection/disable` |
| [`check_protection`](#check_protection) | `write` | POST | `/protection/check` |
| [`list_profile_changes`](#list_profile_changes) | `read` | GET | `/protection/changes` |
| [`keep_profile_change`](#keep_profile_change) | `write` | POST | `/protection/changes/{change_id}/keep` |
| [`restore_profile_change`](#restore_profile_change) | `write` | POST | `/protection/changes/{change_id}/restore` |
| [`update_profile_fields`](#update_profile_fields) | `write` | POST | `/profile/fields` |
| [`write_business_description`](#write_business_description) | `write` | POST | `/profile/description` |
| [`list_profile_edits`](#list_profile_edits) | `read` | GET | `/profile/edits` |
| [`search_google_categories`](#search_google_categories) | `read` | GET | `/profile/categories` |
| [`list_profile_attributes`](#list_profile_attributes) | `read` | GET | `/profile/attributes` |
| [`get_profile_address`](#get_profile_address) | `read` | GET | `/profile/address` |
| [`get_profile_recommendations`](#get_profile_recommendations) | `read` | GET | `/profile/recommendations` |
| [`run_profile_recommendations`](#run_profile_recommendations) | `run` | POST | `/profile/recommendations` |
| [`calculate_review_goal`](#calculate_review_goal) | `read` | GET | `/reviews/goal` |
| [`create_proposal`](#create_proposal) | `write` | POST | `/proposals` |
| [`list_proposals`](#list_proposals) | `read` | GET | `/proposals` |
| [`revoke_proposal_link`](#revoke_proposal_link) | `write` | POST | `/proposals/{id}/revoke` |
| [`suggest_keywords`](#suggest_keywords) | `read` | GET | `/keywords/suggestions` |
| [`suggest_keywords_ai`](#suggest_keywords_ai) | `run` | POST | `/keywords/suggestions/ai` |
| [`get_keyword_volume`](#get_keyword_volume) | `run` | POST | `/keywords/volume` |
| [`list_keyword_lists`](#list_keyword_lists) | `read` | GET | `/keyword-lists` |
| [`get_keyword_list`](#get_keyword_list) | `read` | GET | `/keyword-lists/{id}` |
| [`create_keyword_list`](#create_keyword_list) | `write` | POST | `/keyword-lists` |
| [`update_keyword_list`](#update_keyword_list) | `write` | POST | `/keyword-lists/{id}` |
| [`delete_keyword_list`](#delete_keyword_list) | `write` | POST | `/keyword-lists/{id}/delete` |
| [`cluster_keyword_list`](#cluster_keyword_list) | `run` | POST | `/keyword-lists/{id}/clusters` |
| [`add_keyword_list_volume`](#add_keyword_list_volume) | `run` | POST | `/keyword-lists/{id}/volume` |
| [`get_present_link`](#get_present_link) | `read` | GET | `/present-link` |
| [`mark_reviews_seen`](#mark_reviews_seen) | `write` | POST | `/reviews/seen` |
| [`upload_post_photo`](#upload_post_photo) | `write` | POST | `/google-posts/photos` |
| [`get_report_schedule`](#get_report_schedule) | `read` | GET | `/reports/schedule` |
| [`save_report_schedule`](#save_report_schedule) | `write` | POST | `/reports/schedule` |
| [`send_report`](#send_report) | `write` | POST | `/reports/{id}/send` |
| [`build_all_reports`](#build_all_reports) | `write` | POST | `/reports/all` |
| [`check_alerts`](#check_alerts) | `write` | POST | `/alerts/check` |
| [`send_test_alert`](#send_test_alert) | `write` | POST | `/alerts/test` |
| [`test_connection`](#test_connection) | `write` | POST | `/connections/test` |
| [`disconnect_google`](#disconnect_google) | `write` | POST | `/connections/google/disconnect` |
| [`list_api_keys`](#list_api_keys) | `read` | GET | `/keys` |
| [`revoke_api_key`](#revoke_api_key) | `write` | POST | `/keys/{id}/revoke` |
| [`list_google_businesses`](#list_google_businesses) | `read` | GET | `/connections/google/businesses` |
| [`save_google_businesses`](#save_google_businesses) | `write` | POST | `/connections/google/businesses` |
| [`refresh_google_businesses`](#refresh_google_businesses) | `write` | POST | `/connections/google/businesses/refresh` |
| [`invite_team_member`](#invite_team_member) | `write` | POST | `/team/invites` |
| [`revoke_team_invite`](#revoke_team_invite) | `write` | POST | `/team/invites/{id}/revoke` |
| [`update_team_member`](#update_team_member) | `write` | POST | `/team/members/{id}` |
| [`remove_team_member`](#remove_team_member) | `write` | POST | `/team/members/{id}/remove` |
| [`save_brand`](#save_brand) | `write` | POST | `/brand` |
| [`get_profile_brand`](#get_profile_brand) | `read` | GET | `/profile-brand` |
| [`save_profile_brand`](#save_profile_brand) | `write` | POST | `/profile-brand` |
| [`list_webhooks`](#list_webhooks) | `read` | GET | `/webhooks` |
| [`create_webhook`](#create_webhook) | `write` | POST | `/webhooks` |
| [`update_webhook`](#update_webhook) | `write` | POST | `/webhooks/{id}` |
| [`delete_webhook`](#delete_webhook) | `write` | POST | `/webhooks/{id}/delete` |
| [`rotate_webhook_secret`](#rotate_webhook_secret) | `write` | POST | `/webhooks/{id}/secret` |
| [`test_webhook`](#test_webhook) | `write` | POST | `/webhooks/{id}/test` |
| [`list_webhook_deliveries`](#list_webhook_deliveries) | `read` | GET | `/webhooks/{id}/deliveries` |
| [`get_my_profile`](#get_my_profile) | `read` | GET | `/me` |
| [`update_my_profile`](#update_my_profile) | `write` | POST | `/me` |
| [`list_connected_agents`](#list_connected_agents) | `read` | GET | `/agents` |
| [`revoke_connected_agent`](#revoke_connected_agent) | `write` | POST | `/agents/{id}/revoke` |
| [`connect_google_with_token`](#connect_google_with_token) | `write` | POST | `/connections/google/token` |
| [`get_billing_portal_link`](#get_billing_portal_link) | `billing` | POST | `/subscription/portal` |
| [`export_credit_movements_csv`](#export_credit_movements_csv) | `read` | GET | `/credit-movements/csv` |

### `get_account`

Account name, this key's name and scopes, whether the account is locked until its first purchase, what to do next, and the list of actions the key can reach now. Start here.

- Scope: `any`
- REST: `GET /api/account/v1`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `account` | string \| null | Account name. |
| `key` | object |  |
| `key.name` | string |  |
| `key.scopes` | (read \| write \| run \| billing)[] |  |
| `locked` | boolean | true until the first payment, a monthly plan or pay as you go. Only the actions listed work until then. |
| `nextSteps` | string[] | What to do now. Empty when the account is open. |
| `actions` | object[] |  |
| `actions[].name` | string |  |
| `actions[].method` | GET \| POST |  |
| `actions[].path` | string | Path under /api/account/v1. |
| `actions[].description` | string |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1"
```

### `list_profiles`

Google Business Profiles linked to this account, with rating and review count. The one marked main is used when an action is called without profile_id.

- Scope: `read`
- REST: `GET /api/account/v1/profiles`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profiles` | object[] |  |
| `profiles[].id` | string | Pass it as profile_id. |
| `profiles[].name` | string |  |
| `profiles[].city` | string \| null |  |
| `profiles[].category` | string \| null |  |
| `profiles[].rating` | number \| null |  |
| `profiles[].reviewCount` | number \| null |  |
| `profiles[].main` | boolean | true for the profile used when profile_id is omitted. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profiles"
```

### `connect_google_business`

Start connecting the account's Google Business Profile. Returns a link, and a QR code of it, for a person of this account to open in a browser: they sign in to Open Map SEO if needed, Google asks them to allow access, and the page then says they can go back to you. The link works for one hour. Then call get_google_connection until connected is true. Owner or manager only. Free.

- Scope: `write`
- REST: `POST /api/account/v1/connections/google/connect`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `url` | string | Link for the person to open in a browser. |
| `expiresAt` | string | When the link stops working. |
| `alreadyConnected` | boolean | true when Google is already connected; opening the link connects it again. |
| `qrSvg` | string | QR code of url as an SVG document. |
| `qrPngDataUrl` | string | QR code of url as a PNG data: URL. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/connections/google/connect"
```

### `get_google_connection`

Whether the account's Google Business Profile is connected, the Google account it uses, how many businesses Google listed and which of them are in use as profiles. Call it after connect_google_business until connected is true; a person picks the businesses to use at chooseUrl.

- Scope: `read`
- REST: `GET /api/account/v1/connections/google`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connected` | boolean |  |
| `state` | not_connected \| dropped \| connected | dropped: it was connected but Google stopped accepting the access; connect again. |
| `account` | string \| null | Name of the connected Google account as Google lists it. |
| `connectedAt` | string \| null | ISO 8601 date and time, UTC. |
| `businessesFound` | number | Businesses Google listed for the connected account. |
| `businessesInUse` | number | How many of them are in use as profiles of this account. |
| `inUse` | object[] | The businesses in use, up to 200. |
| `inUse[].id` | string |  |
| `inUse[].title` | string |  |
| `inUse[].city` | string \| null |  |
| `chooseUrl` | string | Page where a person picks which businesses to use. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/connections/google"
```

### `get_profile`

One business profile in full: address, phone, website, categories, Google ids, rating, and the latest health reading with the public data read from Google.

- Scope: `read`
- REST: `GET /api/account/v1/profiles/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Profile id from list_profiles. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `city` | string \| null |  |
| `address` | string \| null |  |
| `phone` | string \| null |  |
| `website` | string \| null |  |
| `category` | string \| null |  |
| `additionalCategories` | string[] |  |
| `placeId` | string \| null |  |
| `cid` | string \| null |  |
| `mapsLink` | string \| null |  |
| `claimed` | boolean \| null |  |
| `rating` | number \| null |  |
| `reviewCount` | number \| null |  |
| `main` | boolean | true for the profile used when profile_id is omitted. |
| `updatedAt` | string | ISO 8601 date and time, UTC. |
| `latestHealth` | object \| null |  |
| `latestHealth.readAt` | string | ISO 8601 date and time, UTC. |
| `latestHealth.score` | number |  |
| `latestHealth.readings` | number | Health readings stored for this profile. |
| `latestHealth.data` | object | Public profile data read from Google at that time. |
| `latestHealth.data.placeId` | string |  |
| `latestHealth.data.name` | string |  |
| `latestHealth.data.claimed` | boolean \| null |  |
| `latestHealth.data.primaryCategory` | string \| null |  |
| `latestHealth.data.additionalCategories` | string[] |  |
| `latestHealth.data.description` | string \| null |  |
| `latestHealth.data.phone` | string \| null |  |
| `latestHealth.data.site` | string \| null |  |
| `latestHealth.data.daysWithHours` | number | Days of the week with opening hours, 0 to 7. |
| `latestHealth.data.fullAddress` | boolean |  |
| `latestHealth.data.photoCount` | number |  |
| `latestHealth.data.hasCover` | boolean |  |
| `latestHealth.data.googleRating` | number \| null |  |
| `latestHealth.data.reviewCount` | number |  |
| `latestHealth.data.attributes` | string[] |  |
| `latestHealth.data.services` | string[] |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profiles/ID"
```

### `list_locations`

Every location of the account with its Google group, rating, review count, health score, how many health items are ready, and the team members assigned to it.

- Scope: `read`
- REST: `GET /api/account/v1/locations`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `locations` | object[] |  |
| `locations[].id` | string | Profile id. Pass it as profile_id. |
| `locations[].name` | string |  |
| `locations[].city` | string \| null |  |
| `locations[].category` | string \| null |  |
| `locations[].group` | string \| null | Google Business account or location group. |
| `locations[].main` | boolean |  |
| `locations[].rating` | number \| null |  |
| `locations[].reviewCount` | number \| null |  |
| `locations[].healthScore` | number \| null |  |
| `locations[].readyItems` | number \| null |  |
| `locations[].totalItems` | number \| null |  |
| `locations[].healthReadAt` | string \| null | ISO 8601 date and time, UTC. |
| `locations[].owners` | string[] | Names of the team members assigned to the location. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/locations"
```

### `get_overview`

The Home screen in one call: the balance, whether Google Business Profile is connected, and each profile with rating and latest health score by group.

- Scope: `read`
- REST: `GET /api/account/v1/overview`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `balance` | number |  |
| `googleConnected` | boolean |  |
| `profiles` | object[] |  |
| `profiles[].id` | string |  |
| `profiles[].name` | string |  |
| `profiles[].city` | string \| null |  |
| `profiles[].category` | string \| null |  |
| `profiles[].main` | boolean |  |
| `profiles[].rating` | number \| null |  |
| `profiles[].reviewCount` | number \| null |  |
| `profiles[].health` | object \| null |  |
| `profiles[].health.score` | number |  |
| `profiles[].health.readyItems` | number |  |
| `profiles[].health.totalItems` | number |  |
| `profiles[].health.readAt` | string | ISO 8601 date and time, UTC. |
| `profiles[].health.groups` | object[] |  |
| `profiles[].health.groups[].group` | info \| photos \| hours \| services |  |
| `profiles[].health.groups[].score` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/overview"
```

### `get_google_listing`

The connected Google Business listing read live from Google: title, description, opening hours, services and category. Needs Google Business connected. Works on the Google profile linked to the chosen profile.

- Scope: `read`
- REST: `GET /api/account/v1/google-listing`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `language` | en \| pt-BR \| es | no | Language for text sent to or read from Google. Default "en". |
| `profile_id` | string | no | Profile id from list_profiles. Omit it for the main profile. The call goes to the Google business linked to this profile; a profile with no Google link answers 409 no_google_link. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connection` | not_connected \| dropped \| connected | State of the Google Business connection. |
| `location` | string \| null | Name of the connected Google business. |
| `listing` | object \| null | null unless connection is connected. |
| `listing.title` | string |  |
| `listing.description` | string |  |
| `listing.category` | string \| null |  |
| `listing.hours` | object[] |  |
| `listing.hours[].day` | MONDAY \| TUESDAY \| WEDNESDAY \| THURSDAY \| FRIDAY \| SATURDAY \| SUNDAY |  |
| `listing.hours[].opens` | string | HH:MM. |
| `listing.hours[].closes` | string | HH:MM. |
| `listing.services` | object[] |  |
| `listing.services[].name` | string |  |
| `listing.services[].description` | string |  |
| `listing.structuredServices` | number | Services Google keeps in its own catalogue, not listed in services. |
| `listing.servicesEditable` | boolean |  |
| `listing.mapsLink` | string \| null |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/google-listing"
```

### `get_profile_insights`

Google Business performance of the connected business: views, searches, calls, direction requests, website clicks and bookings for the period, compared with the period before. Needs Google Business connected. Works on the Google profile linked to the chosen profile. Every day read is stored, so 365 and 545 days (12 and 18 months) also count days Google no longer keeps; history says where the stored data starts. searchTermTrends compares the last 3 full months with the 3 before.

- Scope: `read`
- REST: `GET /api/account/v1/insights`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `days` | 30 \| 90 \| 180 \| 365 \| 545 | no | Period in days: 30 days, or 3, 6, 12 and 18 months. Only 30, 90, 180, 365 or 545 is accepted. Default 30. |
| `profile_id` | string | no | Profile id from list_profiles. Omit it for the main profile. The call goes to the Google business linked to this profile; a profile with no Google link answers 409 no_google_link. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connection` | not_connected \| dropped \| connected | State of the Google Business connection. |
| `location` | string \| null | Name of the connected Google business. |
| `insights` | object \| null | null unless connection is connected. |
| `insights.days` | number |  |
| `insights.from` | string | First day of the period, YYYY-MM-DD. |
| `insights.to` | string | Last day of the period, YYYY-MM-DD. |
| `insights.current` | object |  |
| `insights.current.views` | number |  |
| `insights.current.searchMobile` | number |  |
| `insights.current.searchDesktop` | number |  |
| `insights.current.mapsMobile` | number |  |
| `insights.current.mapsDesktop` | number |  |
| `insights.current.search` | number |  |
| `insights.current.maps` | number |  |
| `insights.current.mobile` | number |  |
| `insights.current.desktop` | number |  |
| `insights.current.calls` | number |  |
| `insights.current.directions` | number |  |
| `insights.current.websiteClicks` | number |  |
| `insights.current.messages` | number |  |
| `insights.current.bookings` | number |  |
| `insights.current.actions` | number | Calls, directions, website clicks, messages and bookings together. |
| `insights.previous` | object | The same length of time right before the period. |
| `insights.previous.views` | number |  |
| `insights.previous.searchMobile` | number |  |
| `insights.previous.searchDesktop` | number |  |
| `insights.previous.mapsMobile` | number |  |
| `insights.previous.mapsDesktop` | number |  |
| `insights.previous.search` | number |  |
| `insights.previous.maps` | number |  |
| `insights.previous.mobile` | number |  |
| `insights.previous.desktop` | number |  |
| `insights.previous.calls` | number |  |
| `insights.previous.directions` | number |  |
| `insights.previous.websiteClicks` | number |  |
| `insights.previous.messages` | number |  |
| `insights.previous.bookings` | number |  |
| `insights.previous.actions` | number | Calls, directions, website clicks, messages and bookings together. |
| `insights.series` | object[] |  |
| `insights.series[].from` | string |  |
| `insights.series[].views` | number |  |
| `insights.series[].actions` | number |  |
| `insights.series[].searchMobile` | number |  |
| `insights.series[].searchDesktop` | number |  |
| `insights.series[].mapsMobile` | number |  |
| `insights.series[].mapsDesktop` | number |  |
| `insights.searchTerms` | object[] |  |
| `insights.searchTerms[].term` | string |  |
| `insights.searchTerms[].impressions` | number \| null |  |
| `insights.searchTerms[].below` | number \| null | Google only says the term had fewer impressions than this. |
| `insights.searchTermMonths` | object |  |
| `insights.searchTermMonths.from` | string |  |
| `insights.searchTermMonths.to` | string |  |
| `insights.empty` | boolean | true when Google returned no data for the period. |
| `insights.history` | object | Where the stored history starts. |
| `insights.history.storedSince` | string \| null | First day stored for this business, YYYY-MM-DD. null before the first read. |
| `insights.history.dataFrom` | string | First day with data: the earlier of storedSince and the oldest day Google still keeps (about 18 months back). |
| `insights.history.complete` | boolean | false when the period starts before dataFrom, so its first days count as zero. |
| `insights.history.previousComplete` | boolean | false when the period before starts before dataFrom; its comparison is then not like for like. |
| `insights.searchTermTrends` | object | Rising and falling search terms: the last 3 full months against the 3 before. |
| `insights.searchTermTrends.recent` | object | Months compared, YYYY-MM. |
| `insights.searchTermTrends.recent.from` | string |  |
| `insights.searchTermTrends.recent.to` | string |  |
| `insights.searchTermTrends.before` | object |  |
| `insights.searchTermTrends.before.from` | string |  |
| `insights.searchTermTrends.before.to` | string |  |
| `insights.searchTermTrends.ready` | boolean | false until all 6 months are stored; the lists are empty until then. |
| `insights.searchTermTrends.missingMonths` | number |  |
| `insights.searchTermTrends.rising` | object[] | Up to 10 terms with the largest gain. |
| `insights.searchTermTrends.rising[].term` | string |  |
| `insights.searchTermTrends.rising[].recent` | number | Impressions over the last 3 full months. Terms Google reports only as below a threshold count as 0. |
| `insights.searchTermTrends.rising[].before` | number | Impressions over the 3 months before. |
| `insights.searchTermTrends.rising[].change` | number |  |
| `insights.searchTermTrends.rising[].percent` | number \| null | Change in percent. null when before is 0. |
| `insights.searchTermTrends.falling` | object[] | Up to 10 terms with the largest loss. |
| `insights.searchTermTrends.falling[].term` | string |  |
| `insights.searchTermTrends.falling[].recent` | number | Impressions over the last 3 full months. Terms Google reports only as below a threshold count as 0. |
| `insights.searchTermTrends.falling[].before` | number | Impressions over the 3 months before. |
| `insights.searchTermTrends.falling[].change` | number |  |
| `insights.searchTermTrends.falling[].percent` | number \| null | Change in percent. null when before is 0. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/insights"
```

### `get_search_console`

Search Console data for a profile's website: clicks, impressions, top searches and pages. Needs Google Business connected with Search Console access.

- Scope: `read`
- REST: `GET /api/account/v1/search-console`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connection` | not_connected \| dropped \| connected \| no_property \| no_website \| missing_permission |  |
| `site` | string \| null |  |
| `properties` | string[] | Optional. Search Console properties of the Google account. Only sent when connection is no_property. |
| `data` | object \| null | null unless connection is connected. |
| `data.property` | string |  |
| `data.period` | object |  |
| `data.period.from` | string |  |
| `data.period.to` | string |  |
| `data.totals` | object |  |
| `data.totals.clicks` | number |  |
| `data.totals.impressions` | number |  |
| `data.totals.ctr` | number | Clicks divided by impressions, 0 to 1. |
| `data.totals.position` | number | Average position. |
| `data.previous` | object |  |
| `data.previous.clicks` | number |  |
| `data.previous.impressions` | number |  |
| `data.previous.ctr` | number | Clicks divided by impressions, 0 to 1. |
| `data.previous.position` | number | Average position. |
| `data.weeks` | object[] |  |
| `data.weeks[].from` | string |  |
| `data.weeks[].clicks` | number |  |
| `data.weeks[].impressions` | number |  |
| `data.searches` | object[] |  |
| `data.searches[].search` | string |  |
| `data.searches[].clicks` | number |  |
| `data.searches[].impressions` | number |  |
| `data.searches[].ctr` | number |  |
| `data.searches[].position` | number |  |
| `data.searches[].positionBefore` | number \| null |  |
| `data.pages` | object[] |  |
| `data.pages[].page` | string |  |
| `data.pages[].clicks` | number |  |
| `data.pages[].impressions` | number |  |
| `data.pages[].position` | number |  |
| `data.pagesWithImpressions` | number |  |
| `data.highlights` | object[] |  |
| `data.highlights[].search` | string |  |
| `data.highlights[].kind` | few_clicks \| lost_position |  |
| `data.highlights[].impressions` | number |  |
| `data.highlights[].ctr` | number |  |
| `data.highlights[].position` | number |  |
| `data.highlights[].positionBefore` | number \| null |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/search-console"
```

### `list_connections`

The Google Business connection of the account: connected Google account, when it was last verified, and how many of its businesses are in use. Never returns tokens.

- Scope: `read`
- REST: `GET /api/account/v1/connections`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connections` | object[] |  |
| `connections[].network` | "google_business" |  |
| `connections[].accountName` | string \| null |  |
| `connections[].expiresAt` | string \| null | ISO 8601 date and time, UTC. |
| `connections[].verifiedAt` | string \| null | ISO 8601 date and time, UTC. |
| `connections[].viaOAuth` | boolean |  |
| `connections[].renewsItself` | boolean |  |
| `connections[].businesses` | object \| null |  |
| `connections[].businesses.total` | number |  |
| `connections[].businesses.inUse` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/connections"
```

### `get_review_card`

The link customers open to write a Google review for a profile, and a QR code of it as SVG. Free.

- Scope: `read`
- REST: `GET /api/account/v1/review-card`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `link` | string |  |
| `qrSvg` | string | The QR code as an SVG document. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/review-card"
```

### `get_insights_history`

Stored Google Business performance of a profile, month by month, for the last 3, 6, 12 or 18 full months, and its rising and falling search terms (the last 3 full months against the 3 before). Free. Every daily figure and monthly search term count read from Google is kept, and a daily job adds the rest, so the history goes back further than Google's own window as time passes. The call first reads what is new from Google when the account is connected.

- Scope: `read`
- REST: `GET /api/account/v1/insights/history`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `months` | 3 \| 6 \| 12 \| 18 | no | Full months to return: 3, 6, 12 or 18. Default 12. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `linked` | boolean | false when the profile is not linked to a Google business; nothing is stored for it then. |
| `refreshed` | boolean | true when new data was read from Google during this call. |
| `storedSince` | string \| null | First day stored, YYYY-MM-DD. null when nothing is stored yet. |
| `months` | object[] | Oldest first. Months with nothing stored are left out. |
| `months[].views` | number |  |
| `months[].searchMobile` | number |  |
| `months[].searchDesktop` | number |  |
| `months[].mapsMobile` | number |  |
| `months[].mapsDesktop` | number |  |
| `months[].search` | number |  |
| `months[].maps` | number |  |
| `months[].mobile` | number |  |
| `months[].desktop` | number |  |
| `months[].calls` | number |  |
| `months[].directions` | number |  |
| `months[].websiteClicks` | number |  |
| `months[].messages` | number |  |
| `months[].bookings` | number |  |
| `months[].actions` | number | Calls, directions, website clicks, messages and bookings together. |
| `months[].month` | string | YYYY-MM. |
| `months[].days` | number | Days stored in that month. |
| `searchTermTrends` | object | Rising and falling search terms: the last 3 full months against the 3 before. |
| `searchTermTrends.recent` | object | Months compared, YYYY-MM. |
| `searchTermTrends.recent.from` | string |  |
| `searchTermTrends.recent.to` | string |  |
| `searchTermTrends.before` | object |  |
| `searchTermTrends.before.from` | string |  |
| `searchTermTrends.before.to` | string |  |
| `searchTermTrends.ready` | boolean | false until all 6 months are stored; the lists are empty until then. |
| `searchTermTrends.missingMonths` | number |  |
| `searchTermTrends.rising` | object[] | Up to 10 terms with the largest gain. |
| `searchTermTrends.rising[].term` | string |  |
| `searchTermTrends.rising[].recent` | number | Impressions over the last 3 full months. Terms Google reports only as below a threshold count as 0. |
| `searchTermTrends.rising[].before` | number | Impressions over the 3 months before. |
| `searchTermTrends.rising[].change` | number |  |
| `searchTermTrends.rising[].percent` | number \| null | Change in percent. null when before is 0. |
| `searchTermTrends.falling` | object[] | Up to 10 terms with the largest loss. |
| `searchTermTrends.falling[].term` | string |  |
| `searchTermTrends.falling[].recent` | number | Impressions over the last 3 full months. Terms Google reports only as below a threshold count as 0. |
| `searchTermTrends.falling[].before` | number | Impressions over the 3 months before. |
| `searchTermTrends.falling[].change` | number |  |
| `searchTermTrends.falling[].percent` | number \| null | Change in percent. null when before is 0. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/insights/history"
```

### `get_credits`

The balance, the last 20 credit movements, and the full price list: what every priced item costs in credits and how many units that price pays for. While a discount is running, prices has the price in force, regularPrices the price without it, and discount says the percent and the last day. A discount applies to the total of a read and rounds up, so a read of several units can cost less than the units times the unit price. Costs written in the action descriptions are regular prices, so during a launch discount this answer is the price in force.

- Scope: `read`
- REST: `GET /api/account/v1/credits`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `balance` | number |  |
| `movements` | object[] |  |
| `movements[].type` | spend \| refund \| top_up \| adjustment \| payment_reversal \| other |  |
| `movements[].credits` | number | Negative when credits left the balance. |
| `movements[].item` | string | A key of prices, a monthly plan id, payg for pay as you go, the pack id of an older purchase, adjustment, stripe_refund, stripe_dispute or stripe_dispute_won for a refunded or disputed payment, or other. |
| `movements[].balanceAfter` | number |  |
| `movements[].at` | string | ISO 8601 date and time, UTC. |
| `prices` | object | Credits that every priced item costs for the number of units in priceUnits, with any running discount applied. |
| `prices.connectProfile` | number |  |
| `prices.health` | number |  |
| `prices.gridPoint` | number |  |
| `prices.gridPointPremium` | number |  |
| `prices.gridPointUltra` | number |  |
| `prices.categoriesGridFallback` | number |  |
| `prices.categoriesAnalysis` | number |  |
| `prices.categoriesCompletion` | number |  |
| `prices.localKeywords` | number |  |
| `prices.localKeywordsLive` | number |  |
| `prices.keywordVolume` | number |  |
| `prices.monitoringMonth` | number |  |
| `prices.protectionMonth` | number |  |
| `prices.reviewDraft` | number |  |
| `prices.reviewDraftOwnAiKey` | number |  |
| `prices.preAnalysisQuick` | number |  |
| `prices.preAnalysisFull` | number |  |
| `prices.competitors` | number |  |
| `prices.keywordGap` | number |  |
| `prices.reviewsAnalysisPer100` | number |  |
| `prices.postsAnalysis` | number |  |
| `prices.leadSearch` | number |  |
| `prices.reviewCardOtherBusiness` | number |  |
| `prices.reviewCard` | number |  |
| `prices.trendStandard` | number |  |
| `prices.trendLive` | number |  |
| `prices.hotelReviewsAnalysis` | number |  |
| `prices.aiOverviewCheck` | number |  |
| `prices.citations` | number |  |
| `prices.domainOverview` | number |  |
| `prices.domainBacklinks` | number |  |
| `prices.rankingKeyword` | number |  |
| `prices.competitorReviewThemes` | number |  |
| `prices.businessSearch` | number |  |
| `prices.postImage` | number |  |
| `prices.aiAnswerClaude` | number |  |
| `prices.aiAnswerPerplexity` | number |  |
| `prices.moreKeywords` | number |  |
| `prices.alertEmail` | number |  |
| `regularPrices` | object | Credits per unit of every priced item without a discount. Equal to prices when no discount is running. |
| `regularPrices.connectProfile` | number |  |
| `regularPrices.health` | number |  |
| `regularPrices.gridPoint` | number |  |
| `regularPrices.gridPointPremium` | number |  |
| `regularPrices.gridPointUltra` | number |  |
| `regularPrices.categoriesGridFallback` | number |  |
| `regularPrices.categoriesAnalysis` | number |  |
| `regularPrices.categoriesCompletion` | number |  |
| `regularPrices.localKeywords` | number |  |
| `regularPrices.localKeywordsLive` | number |  |
| `regularPrices.keywordVolume` | number |  |
| `regularPrices.monitoringMonth` | number |  |
| `regularPrices.protectionMonth` | number |  |
| `regularPrices.reviewDraft` | number |  |
| `regularPrices.reviewDraftOwnAiKey` | number |  |
| `regularPrices.preAnalysisQuick` | number |  |
| `regularPrices.preAnalysisFull` | number |  |
| `regularPrices.competitors` | number |  |
| `regularPrices.keywordGap` | number |  |
| `regularPrices.reviewsAnalysisPer100` | number |  |
| `regularPrices.postsAnalysis` | number |  |
| `regularPrices.leadSearch` | number |  |
| `regularPrices.reviewCardOtherBusiness` | number |  |
| `regularPrices.reviewCard` | number |  |
| `regularPrices.trendStandard` | number |  |
| `regularPrices.trendLive` | number |  |
| `regularPrices.hotelReviewsAnalysis` | number |  |
| `regularPrices.aiOverviewCheck` | number |  |
| `regularPrices.citations` | number |  |
| `regularPrices.domainOverview` | number |  |
| `regularPrices.domainBacklinks` | number |  |
| `regularPrices.rankingKeyword` | number |  |
| `regularPrices.competitorReviewThemes` | number |  |
| `regularPrices.businessSearch` | number |  |
| `regularPrices.postImage` | number |  |
| `regularPrices.aiAnswerClaude` | number |  |
| `regularPrices.aiAnswerPerplexity` | number |  |
| `regularPrices.moreKeywords` | number |  |
| `regularPrices.alertEmail` | number |  |
| `discount` | object \| null | null when no discount is running. |
| `discount.percent` | number | Percent taken off the credits of every paid read. |
| `discount.until` | string | Last day of the discount as YYYY-MM-DD. |
| `priceUnits` | object | Units that the price of each item pays for. It is 1 except for gridPoint, which is 3: a standard grid costs 1 credit for every 3 pins, rounded up once per grid. |
| `priceUnits.connectProfile` | number |  |
| `priceUnits.health` | number |  |
| `priceUnits.gridPoint` | number |  |
| `priceUnits.gridPointPremium` | number |  |
| `priceUnits.gridPointUltra` | number |  |
| `priceUnits.categoriesGridFallback` | number |  |
| `priceUnits.categoriesAnalysis` | number |  |
| `priceUnits.categoriesCompletion` | number |  |
| `priceUnits.localKeywords` | number |  |
| `priceUnits.localKeywordsLive` | number |  |
| `priceUnits.keywordVolume` | number |  |
| `priceUnits.monitoringMonth` | number |  |
| `priceUnits.protectionMonth` | number |  |
| `priceUnits.reviewDraft` | number |  |
| `priceUnits.reviewDraftOwnAiKey` | number |  |
| `priceUnits.preAnalysisQuick` | number |  |
| `priceUnits.preAnalysisFull` | number |  |
| `priceUnits.competitors` | number |  |
| `priceUnits.keywordGap` | number |  |
| `priceUnits.reviewsAnalysisPer100` | number |  |
| `priceUnits.postsAnalysis` | number |  |
| `priceUnits.leadSearch` | number |  |
| `priceUnits.reviewCardOtherBusiness` | number |  |
| `priceUnits.reviewCard` | number |  |
| `priceUnits.trendStandard` | number |  |
| `priceUnits.trendLive` | number |  |
| `priceUnits.hotelReviewsAnalysis` | number |  |
| `priceUnits.aiOverviewCheck` | number |  |
| `priceUnits.citations` | number |  |
| `priceUnits.domainOverview` | number |  |
| `priceUnits.domainBacklinks` | number |  |
| `priceUnits.rankingKeyword` | number |  |
| `priceUnits.competitorReviewThemes` | number |  |
| `priceUnits.businessSearch` | number |  |
| `priceUnits.postImage` | number |  |
| `priceUnits.aiAnswerClaude` | number |  |
| `priceUnits.aiAnswerPerplexity` | number |  |
| `priceUnits.moreKeywords` | number |  |
| `priceUnits.alertEmail` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/credits"
```

### `list_credit_movements`

The credit history of the account, newest first: every credit that came in or left, with what it was for, the profile when the movement belongs to one, and the balance after it. Filter by type and by month; the month is read in time_zone. Free.

- Scope: `read`
- REST: `GET /api/account/v1/credit-movements`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `type` | spend \| refund \| top_up \| adjustment \| payment_reversal \| other | no | Only movements of this type. |
| `month` | string | no | Only movements of this month, as YYYY-MM. |
| `time_zone` | string | no | IANA time zone the month is read in, such as America/Sao_Paulo. Defaults to UTC. |
| `limit` | integer | no |  Default 50. |
| `offset` | integer | no |  Default 0. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `total` | number | Movements that match the filters. |
| `balance` | number |  |
| `movements` | object[] |  |
| `movements[].id` | string |  |
| `movements[].at` | string | ISO 8601 date and time, UTC. |
| `movements[].type` | spend \| refund \| top_up \| adjustment \| payment_reversal \| other |  |
| `movements[].item` | string | Same names as in get_credits. |
| `movements[].profile` | object \| null | The profile the movement belongs to, when its reference names one the key can see. |
| `movements[].profile.id` | string |  |
| `movements[].profile.name` | string |  |
| `movements[].credits` | number | Negative when credits left the balance. |
| `movements[].balanceAfter` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/credit-movements"
```

### `list_credit_packs`

What this server sells: monthly plans, whose credits land on every paid month and add up, and the pay-as-you-go rule, one payment of any whole amount in US dollars. Prices are in US cents; the processing fee in feePercent is added on top at checkout. Credits never expire.

- Scope: `read`
- REST: `GET /api/account/v1/credit-packs`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `plans` | object[] |  |
| `plans[].id` | string | Pass it to create_checkout as plan_id. |
| `plans[].interval` | "month" |  |
| `plans[].credits` | number | Credits added on every paid month. |
| `plans[].usdCents` | number | Plan price per month, before the processing fee. |
| `plans[].totalUsdCents` | number | What the person pays per month, with the processing fee. |
| `payAsYouGo` | object |  |
| `payAsYouGo.minUsd` | number | Smallest amount_usd create_checkout accepts. |
| `payAsYouGo.maxUsd` | number | Largest amount_usd create_checkout accepts. |
| `payAsYouGo.rateUsdCents` | number |  |
| `payAsYouGo.rateCredits` | number | credits = floor(amount_usd x 100 x rateCredits / rateUsdCents). |
| `payAsYouGo.minCredits` | number | Credits that minUsd buys. |
| `payAsYouGo.minTotalUsdCents` | number | What the person pays for minUsd, with the processing fee. |
| `feePercent` | number | Processing fee in percent, added to the plan price or the amount at checkout. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/credit-packs"
```

### `create_checkout`

Create a Stripe checkout link, with a QR code of it, for a monthly plan (plan_id) or to pay as you go (amount_usd, whole dollars from 10 to 1000). Send exactly one of the two. Show the link or the QR to a person: they open it and pay. Credits land when Stripe confirms; call get_checkout with sessionId to know when. A plan renews every month until cancel_subscription. Nothing is charged by this call. Works before the first purchase.

- Scope: `billing`
- REST: `POST /api/account/v1/checkouts`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `plan_id` | string | no | Monthly plan id from list_credit_packs. |
| `amount_usd` | integer | no | Pay as you go: whole US dollars, 10 to 1000. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `url` | string | Payment page for a person to open. |
| `sessionId` | string | Pass it to get_checkout. |
| `kind` | plan \| payg | plan starts a monthly subscription; payg is one payment. |
| `planId` | string \| null |  |
| `amountUsd` | number | Plan price per month or the pay-as-you-go amount, before the fee, in US dollars. |
| `credits` | number | Credits this payment adds; for a plan, every paid month. |
| `totalUsdCents` | number | What the person pays: the price plus the processing fee. Every month for a plan. |
| `feeUsdCents` | number |  |
| `feePercent` | number | Processing fee in percent of the price. |
| `expiresAt` | string | The link stops working after this. |
| `qrSvg` | string | QR code of url as an SVG document. |
| `qrPngDataUrl` | string | QR code of url as a PNG data: URL. On MCP it also comes as an image content block. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/checkouts"
```

### `get_subscription`

The monthly plan of the account: plan, credits per month, Stripe status, whether it was cancelled and when the paid month ends. A person can also change the card or cancel in Manage subscription, in the app.

- Scope: `billing`
- REST: `GET /api/account/v1/subscription`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `subscription` | object \| null | null when the account never had a monthly plan. |
| `subscription.id` | string |  |
| `subscription.planId` | string \| null |  |
| `subscription.credits` | number \| null | Credits added on every paid month. |
| `subscription.usdCents` | number \| null | Plan price per month before the processing fee. null when the plan is no longer on sale. |
| `subscription.status` | string | Stripe status: active, trialing, past_due, unpaid, incomplete, canceled or incomplete_expired. |
| `subscription.cancelAtPeriodEnd` | boolean | true once cancelled: it ends at currentPeriodEnd and is not charged again. |
| `subscription.currentPeriodEnd` | string \| null | End of the month already paid: the next renewal, or the end of a cancelled plan. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/subscription"
```

### `cancel_subscription`

Cancel the monthly plan at the end of the month already paid. Nothing else is charged, the plan keeps working until currentPeriodEnd, and credits already added stay. Calling it again changes nothing.

- Scope: `billing`
- REST: `POST /api/account/v1/subscription/cancel`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `subscription` | object \| null | null when the account never had a monthly plan. |
| `subscription.id` | string |  |
| `subscription.planId` | string \| null |  |
| `subscription.credits` | number \| null | Credits added on every paid month. |
| `subscription.usdCents` | number \| null | Plan price per month before the processing fee. null when the plan is no longer on sale. |
| `subscription.status` | string | Stripe status: active, trialing, past_due, unpaid, incomplete, canceled or incomplete_expired. |
| `subscription.cancelAtPeriodEnd` | boolean | true once cancelled: it ends at currentPeriodEnd and is not charged again. |
| `subscription.currentPeriodEnd` | string \| null | End of the month already paid: the next renewal, or the end of a cancelled plan. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/subscription/cancel"
```

### `list_grids`

The latest rank grids of a profile: keyword, size, level, nearby average rank, pins in the top 3, and ARP, ATRP and SoLV.

- Scope: `read`
- REST: `GET /api/account/v1/grids`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `grids` | object[] |  |
| `grids[].id` | string |  |
| `grids[].keyword` | string |  |
| `grids[].size` | number | Pins per side. |
| `grids[].level` | standard \| premium \| ultra | Reading level: standard and premium read the top 20 per pin, ultra reads the top 100. |
| `grids[].nearbyAverage` | number | Average rank of the pins closest to the business. |
| `grids[].inTop3` | number | Pins where the business is in the top 3. |
| `grids[].total` | number | Pins in the grid. |
| `grids[].top3Percent` | number | Share of the pins where the business is in the top 3, 0 to 100. |
| `grids[].depth` | number | Ranks searched at each pin: 20 at standard and premium, 100 at ultra. |
| `grids[].arp` | number \| null | ARP, average rank position: the average rank over the pins where the business ranks within depth. null when it ranks at no pin. |
| `grids[].atrp` | number | ATRP, average total rank position: the average rank over every pin, where a pin outside depth counts as depth + 1 (21 at standard and premium, 101 at ultra). |
| `grids[].solv` | number | SoLV, share of local voice: the share of pins where the business is in the top 3, 0 to 100. |
| `grids[].gridCenter` | object \| null | Where the pins were laid out when the grid centre was moved away from the business. null when the grid is centred on the business. |
| `grids[].gridCenter.latitude` | number |  |
| `grids[].gridCenter.longitude` | number |  |
| `grids[].readAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/grids"
```

### `get_grid`

One rank grid of any profile of the account, with its level and every pin (latitude, longitude, rank or null when outside the top 20, or outside the top 100 at the ultra level) and the competitors found around the profile.

- Scope: `read`
- REST: `GET /api/account/v1/grids/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Grid id from list_grids or run_grid. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profileId` | string |  |
| `profileName` | string | Name of the business. |
| `keyword` | string |  |
| `size` | number |  |
| `radiusKm` | number | Distance from the grid centre to the outermost row or column of pins, in km. A 15 x 15 grid with pins 1 km apart has a 7 km radius. |
| `level` | standard \| premium \| ultra | Reading level: standard and premium read the top 20 per pin, ultra reads the top 100. |
| `center` | object | Position of the business on the map. |
| `center.latitude` | number |  |
| `center.longitude` | number |  |
| `gridCenter` | object \| null | Where the pins were laid out when the grid centre was moved away from the business. null when the grid is centred on the business. |
| `gridCenter.latitude` | number |  |
| `gridCenter.longitude` | number |  |
| `credits` | number | Credits this grid cost. |
| `readAt` | string | ISO 8601 date and time, UTC. |
| `average` | number | Average rank over every pin. A pin outside the top 20 counts as 21. |
| `nearbyAverage` | number | Average rank of the pins closest to the business. |
| `inTop3` | number | Pins where the business is in the top 3. |
| `total` | number | Pins in the grid. |
| `top3Percent` | number | Share of the pins where the business is in the top 3, 0 to 100. |
| `depth` | number | Ranks searched at each pin: 20 at standard and premium, 100 at ultra. |
| `arp` | number \| null | ARP, average rank position: the average rank over the pins where the business ranks within depth. null when it ranks at no pin. |
| `atrp` | number | ATRP, average total rank position: the average rank over every pin, where a pin outside depth counts as depth + 1 (21 at standard and premium, 101 at ultra). |
| `solv` | number | SoLV, share of local voice: the share of pins where the business is in the top 3, 0 to 100. |
| `pins` | any[][] \| null | Measured pins as [row, col] offsets from the business: row below 0 is north, above 0 south; col below 0 is west, above 0 east. null for an even size, which has no centre pin and measured the full size x size square. |
| `spacingKm` | number | Distance between neighbouring pins, in km. |
| `points` | object[] |  |
| `points[].row` | number |  |
| `points[].column` | number |  |
| `points[].latitude` | number |  |
| `points[].longitude` | number |  |
| `points[].rank` | number \| null | null when outside the top 20, or outside the top 100 at the ultra level. |
| `competitors` | object[] |  |
| `competitors[].key` | string |  |
| `competitors[].name` | string |  |
| `competitors[].category` | string \| null |  |
| `competitors[].rating` | number \| null |  |
| `competitors[].reviews` | number \| null |  |
| `competitors[].ranks` | (number \| null)[] | Rank at each pin, in the order of points. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/grids/ID"
```

### `get_grid_link`

The public share link of one rank grid, when it has one: the page a prospect opens without signing in, and its PDF.

- Scope: `read`
- REST: `GET /api/account/v1/grids/{id}/link`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Grid id from list_grids or run_grid. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `shared` | boolean | true while the public link works. |
| `pageUrl` | string \| null | Public page anyone with the link opens without signing in. null when the grid is not shared. |
| `pdfUrl` | string \| null | PDF of the shared grid. null when the grid is not shared. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/grids/ID/link"
```

### `create_grid_link`

Create the public share link of one rank grid: a page with the map, the average rank, the top 3 share and the businesses ahead, under the account's brand. Free. A grid that is already shared keeps its link.

- Scope: `write`
- REST: `POST /api/account/v1/grids/{id}/link`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Grid id from list_grids or run_grid. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `shared` | boolean | true while the public link works. |
| `pageUrl` | string \| null | Public page anyone with the link opens without signing in. null when the grid is not shared. |
| `pdfUrl` | string \| null | PDF of the shared grid. null when the grid is not shared. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/grids/ID/link"
```

### `revoke_grid_link`

Turn off the public share link of one rank grid. The old link answers 404 from then on; creating a link again gives a new address. Free.

- Scope: `write`
- REST: `POST /api/account/v1/grids/{id}/link/revoke`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Grid id from list_grids or run_grid. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `shared` | boolean | true while the public link works. |
| `pageUrl` | string \| null | Public page anyone with the link opens without signing in. null when the grid is not shared. |
| `pdfUrl` | string \| null | PDF of the shared grid. null when the grid is not shared. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/grids/ID/link/revoke"
```

### `run_grid`

Run a rank grid for a keyword. First tell the person the cost in credits and wait for a yes. A grid has size x size pins, or only the pins you list in pins. A 7 km radius is size 15 with spacing_km 1: 225 pins, 75 credits at the standard level. Standard costs 1 credit for every 3 pins, rounded up once per grid (7 x 7 costs 17); premium costs 2 credits per pin and ultra 4. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Standard takes from 20 seconds to a few minutes; premium and ultra take seconds. Returns the grid id; read it with get_grid.

- Scope: `run`
- REST: `POST /api/account/v1/grids`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `keyword` | string | yes |  |
| `size` | integer | no | Pins per side, 3 to 15. For a radius in km, size = 2 x radius / spacing_km + 1. Above a 7 km radius, use a wider spacing_km. Default 7. |
| `language` | string | no | Two-letter search language. Default "en". |
| `level` | standard \| premium \| ultra | no | Reading level: standard is queued and reads the top 20 per pin, premium reads the top 20 in seconds, ultra reads the top 100 in seconds. Default "standard". |
| `pins` | any[][] | no | Pins to measure, as [row, col] offsets from the business, each from -7 to 7: row below 0 is north, col above 0 is east. Must include [0, 0], no repeats, 1 to 225 pins. When given, size is ignored and the cost follows the number of pins. Leave it out for the full size x size square. |
| `spacing_km` | 0.5 \| 1 \| 2 \| 5 | no | Distance between neighbouring pins in km: 0.5, 1, 2 or 5. Defaults to 1. |
| `center` | object | no | Centre of the grid, when it should not be the business: the pins are laid out around this point. It must be within 50 km of the business, or the call fails with center_too_far and charges nothing. Leave it out to centre the grid on the business. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Grid id for get_grid. |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"keyword":"dentist near me"}' "https://openmapseo.com/api/account/v1/grids"
```

### `get_health`

Health readings of a profile: score from 0 to 100 and the profile data read each time. The last 12 readings, oldest first.

- Scope: `read`
- REST: `GET /api/account/v1/health`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `readings` | object[] |  |
| `readings[].readAt` | string | ISO 8601 date and time, UTC. |
| `readings[].score` | number | 0 to 100. |
| `readings[].data` | object \| null | Public profile data read from Google at that time. |
| `readings[].data.placeId` | string |  |
| `readings[].data.name` | string |  |
| `readings[].data.claimed` | boolean \| null |  |
| `readings[].data.primaryCategory` | string \| null |  |
| `readings[].data.additionalCategories` | string[] |  |
| `readings[].data.description` | string \| null |  |
| `readings[].data.phone` | string \| null |  |
| `readings[].data.site` | string \| null |  |
| `readings[].data.daysWithHours` | number | Days of the week with opening hours, 0 to 7. |
| `readings[].data.fullAddress` | boolean |  |
| `readings[].data.photoCount` | number |  |
| `readings[].data.hasCover` | boolean |  |
| `readings[].data.googleRating` | number \| null |  |
| `readings[].data.reviewCount` | number |  |
| `readings[].data.attributes` | string[] |  |
| `readings[].data.services` | string[] |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/health"
```

### `run_health`

Read the profile's health now. Costs 3 credits. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Returns the score; read the detail with get_health.

- Scope: `run`
- REST: `POST /api/account/v1/health`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `score` | number | 0 to 100. |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/health"
```

### `get_competitors`

The latest competitor read of a profile: where it ranks for its category in its city and the top businesses around it.

- Scope: `read`
- REST: `GET /api/account/v1/competitors`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `credits` | number | What run_competitors costs. |
| `latest` | object \| null |  |
| `latest.readAt` | string | ISO 8601 date and time, UTC. |
| `latest.term` | string | The category searched. |
| `latest.city` | string |  |
| `latest.searched` | number | Businesses the search returned. |
| `latest.you` | object |  |
| `latest.you.name` | string |  |
| `latest.you.rank` | number \| null | null when the profile was not in the results. |
| `latest.you.rating` | number \| null |  |
| `latest.you.reviewCount` | number \| null |  |
| `latest.you.hasSite` | boolean |  |
| `latest.you.latitude` | number \| null |  |
| `latest.you.longitude` | number \| null |  |
| `latest.competitors` | object[] |  |
| `latest.competitors[].placeId` | string | Pass it to run_keyword_gap as competitor_place_id. |
| `latest.competitors[].name` | string |  |
| `latest.competitors[].address` | string \| null |  |
| `latest.competitors[].category` | string \| null |  |
| `latest.competitors[].rating` | number \| null |  |
| `latest.competitors[].reviewCount` | number \| null |  |
| `latest.competitors[].site` | string \| null |  |
| `latest.competitors[].phone` | string \| null |  |
| `latest.competitors[].mapsLink` | string \| null |  |
| `latest.competitors[].latitude` | number \| null |  |
| `latest.competitors[].longitude` | number \| null |  |
| `latest.competitors[].rank` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/competitors"
```

### `run_competitors`

Search a profile's competitors now. Costs 15 credits. These are regular prices; a launch discount may lower them, and get_credits has the price in force.

- Scope: `run`
- REST: `POST /api/account/v1/competitors`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |
| `term` | string | The category searched. |
| `city` | string |  |
| `searched` | number | Businesses the search returned. |
| `you` | object |  |
| `you.name` | string |  |
| `you.rank` | number \| null | null when the profile was not in the results. |
| `you.rating` | number \| null |  |
| `you.reviewCount` | number \| null |  |
| `you.hasSite` | boolean |  |
| `you.latitude` | number \| null |  |
| `you.longitude` | number \| null |  |
| `competitors` | object[] |  |
| `competitors[].placeId` | string | Pass it to run_keyword_gap as competitor_place_id. |
| `competitors[].name` | string |  |
| `competitors[].address` | string \| null |  |
| `competitors[].category` | string \| null |  |
| `competitors[].rating` | number \| null |  |
| `competitors[].reviewCount` | number \| null |  |
| `competitors[].site` | string \| null |  |
| `competitors[].phone` | string \| null |  |
| `competitors[].mapsLink` | string \| null |  |
| `competitors[].latitude` | number \| null |  |
| `competitors[].longitude` | number \| null |  |
| `competitors[].rank` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/competitors"
```

### `get_citations`

Citation checks of a profile: directories where the business is listed, whether name, address and phone match, and directories where it is missing. The last 5 checks, newest first.

- Scope: `read`
- REST: `GET /api/account/v1/citations`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `nap` | object \| null | Name, address and phone the directories are compared with. |
| `nap.name` | string |  |
| `nap.address` | string \| null |  |
| `nap.phone` | string \| null |  |
| `nap.city` | string \| null |  |
| `checks` | object[] |  |
| `checks[].readAt` | string | ISO 8601 date and time, UTC. |
| `checks[].country` | string |  |
| `checks[].nap` | object | Name, address and phone the directories are compared with. |
| `checks[].nap.name` | string |  |
| `checks[].nap.address` | string \| null |  |
| `checks[].nap.phone` | string \| null |  |
| `checks[].nap.city` | string \| null |  |
| `checks[].citations` | object[] |  |
| `checks[].citations[].directory` | string | Directory id. |
| `checks[].citations[].directoryName` | string |  |
| `checks[].citations[].url` | string |  |
| `checks[].citations[].title` | string |  |
| `checks[].citations[].nameMatches` | boolean |  |
| `checks[].citations[].phone` | match \| different \| missing |  |
| `checks[].citations[].address` | match \| missing |  |
| `checks[].citations[].source` | page \| snippet | Whether the listing page or only the search snippet was read. |
| `checks[].citations[].state` | consistent \| mismatched \| incomplete |  |
| `checks[].missing` | object[] | Directories where the business was not found. |
| `checks[].missing[].directory` | string |  |
| `checks[].missing[].name` | string |  |
| `checks[].missing[].signupUrl` | string |  |
| `checks[].totalDirectories` | number |  |
| `checks[].consistency` | number \| null | Share of citations that match, 0 to 100. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/citations"
```

### `run_citations`

Check a profile's citations now. Costs 8 credits. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Read the result with get_citations.

- Scope: `run`
- REST: `POST /api/account/v1/citations`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `found` | number | Directories where the business is listed. |
| `mismatched` | number | Listings whose phone or address differs. |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/citations"
```

### `list_lead_searches`

The latest lead searches of the account, including Google Maps lists sent from the Chrome extension.

- Scope: `read`
- REST: `GET /api/account/v1/lead-searches`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `searches` | object[] |  |
| `searches[].id` | string |  |
| `searches[].term` | string |  |
| `searches[].city` | string |  |
| `searches[].country` | string \| null |  |
| `searches[].found` | number | Businesses Google Maps had. |
| `searches[].returned` | number | Businesses stored in the search. |
| `searches[].credits` | number |  |
| `searches[].source` | search \| extension | search: a paid lead search. extension: a Google Maps result list sent free from the Chrome extension. |
| `searches[].createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/lead-searches"
```

### `get_lead_search`

The businesses found by one lead search.

- Scope: `read`
- REST: `GET /api/account/v1/lead-searches/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Search id from list_lead_searches or run_lead_search. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `items` | object[] |  |
| `items[].id` | string |  |
| `items[].name` | string |  |
| `items[].category` | string |  |
| `items[].address` | string |  |
| `items[].phone` | string |  |
| `items[].site` | string |  |
| `items[].rating` | number \| null |  |
| `items[].reviewCount` | number |  |
| `items[].claimed` | boolean \| null |  |
| `items[].placeId` | string \| null |  |
| `items[].mapsLink` | string |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/lead-searches/ID"
```

### `run_lead_search`

Search businesses by term and city on Google Maps. Costs 25 credits; part comes back when few are found. These are regular prices; a launch discount may lower them, and get_credits has the price in force. A repeated idempotency_key returns the stored search at no cost.

- Scope: `run`
- REST: `POST /api/account/v1/lead-searches`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `term` | string | yes | What the business is, for example dentist. |
| `city` | string | yes |  |
| `country` | string | yes | Two-letter country code, for example BR. |
| `limit` | integer | no |  Default 50. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `searchId` | string \| null | Id for get_lead_search. null when nothing was found. |
| `found` | number |  |
| `truncated` | boolean | true when Google Maps had more businesses than limit. |
| `balance` | number \| null |  |
| `items` | object[] |  |
| `items[].id` | string |  |
| `items[].name` | string |  |
| `items[].category` | string |  |
| `items[].address` | string |  |
| `items[].phone` | string |  |
| `items[].site` | string |  |
| `items[].rating` | number \| null |  |
| `items[].reviewCount` | number |  |
| `items[].claimed` | boolean \| null |  |
| `items[].placeId` | string \| null |  |
| `items[].mapsLink` | string |  |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"term":"dentist","city":"Austin","country":"US"}' "https://openmapseo.com/api/account/v1/lead-searches"
```

### `find_grid_center`

Where a rank grid centres, as the map in the grid and campaign screens shows it. Without address: the business position of the profile, the default centre of run_grid and create_campaign. With address: its coordinates, to pass as center to run_grid or create_campaign, and whether it is within the 50 km a grid centre may move from the business. Free.

- Scope: `read`
- REST: `GET /api/account/v1/grid-center`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `address` | string | no | Street address, neighbourhood or place to centre on. Omit for the business itself. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `center` | object |  |
| `center.latitude` | number |  |
| `center.longitude` | number |  |
| `source` | exact \| address \| city \| search | exact: Google's pin of the business. address: its street address. city: the centre of its city, when nothing better was found. search: the address sent. |
| `address` | string \| null | The business address, or the address sent. |
| `distanceKm` | number \| null | Distance from the business. null when the business has no position. |
| `withinReach` | boolean | true when the centre may be used: within 50 km of the business. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/grid-center"
```

### `list_campaigns`

Campaigns of the account: scheduled rank grids with their keywords, grid shape, level, frequency, next run, credits per run and the result of the last run. Each campaign run lands in list_grids with its keyword.

- Scope: `read`
- REST: `GET /api/account/v1/campaigns`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Only campaigns of this profile. Omit for every profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `campaigns` | object[] |  |
| `campaigns[].id` | string |  |
| `campaigns[].profile` | object |  |
| `campaigns[].profile.id` | string |  |
| `campaigns[].profile.name` | string |  |
| `campaigns[].keywords` | string[] |  |
| `campaigns[].size` | number | Pins per side of the square that holds the pins. |
| `campaigns[].pins` | any[][] \| null | Custom pins as [row, col] offsets. null for the full square. |
| `campaigns[].spacingKm` | number |  |
| `campaigns[].center` | object \| null | Centre the pins are laid out around. null to centre every grid on the business. |
| `campaigns[].center.latitude` | number |  |
| `campaigns[].center.longitude` | number |  |
| `campaigns[].level` | standard \| premium \| ultra |  |
| `campaigns[].frequency` | weekly \| biweekly \| monthly |  |
| `campaigns[].weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `campaigns[].hour` | number | Hour of the day, 0 to 23, in time_zone. |
| `campaigns[].timeZone` | string |  |
| `campaigns[].active` | boolean | false while paused. |
| `campaigns[].nextAt` | string | When the next run is due. |
| `campaigns[].creditsPerRun` | number | Sum over the keywords of the grid price for this shape and level, with any running discount. |
| `campaigns[].creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `campaigns[].lastRun` | object \| null | null before the first run. |
| `campaigns[].lastRun.at` | string \| null | When the last grid of that run finished. |
| `campaigns[].lastRun.status` | running \| ok \| partial \| balance \| failed | ok: every grid ran. partial: some failed. balance: skipped because the balance did not cover the whole run. running: grids still queued. |
| `campaigns[].lastRun.grids` | number |  |
| `campaigns[].lastRun.done` | number |  |
| `campaigns[].lastRun.credits` | number | Credits charged by that run. |
| `campaigns[].lastRun.average` | number \| null | Average rank over every pin of every grid of the run. A pin outside the top 20 counts as 21. |
| `campaigns[].lastRun.top3Percent` | number \| null | Share of the pins in the top 3, 0 to 100. |
| `campaigns[].lastRun.depth` | number \| null | Ranks searched at each pin: 20 at standard and premium, 100 at ultra. |
| `campaigns[].lastRun.arp` | number \| null | ARP over every grid of the run: the average rank at the pins where the business ranks within depth. |
| `campaigns[].lastRun.atrp` | number \| null | ATRP over every grid of the run: the average rank at every pin, where a pin outside depth counts as depth + 1. |
| `campaigns[].lastRun.solv` | number \| null | SoLV over every grid of the run: the share of pins in the top 3, 0 to 100. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/campaigns"
```

### `create_campaign`

Schedule rank grids for 1 to 20 keywords of a profile, with the same shape, level and spacing as run_grid. Each run makes and charges one rank grid per keyword: standard costs 1 credit for every 3 pins, rounded up once per grid (7 x 7 is 17), premium 2 and ultra 4 credits per pin. These are regular prices; a launch discount may lower them, and get_credits has the price in force. creditsPerRun is the sum for all keywords. A run is skipped, with an alert, when the balance does not cover all its grids. first_run now queues the first run right away.

- Scope: `run`
- REST: `POST /api/account/v1/campaigns`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `keywords` | string[] | yes | 1 to 20 keywords. Each run makes one rank grid per keyword. |
| `size` | integer | no | Pins per side, 3 to 15. Defaults to 7. |
| `pins` | any[][] | no | Pins to measure, as [row, col] offsets from the business, each from -7 to 7. Must include [0, 0]. Leave it out for the full size x size square. |
| `spacing_km` | 0.5 \| 1 \| 2 \| 5 | no | Distance between neighbouring pins in km: 0.5, 1, 2 or 5. Defaults to 1. |
| `level` | standard \| premium \| ultra | no | standard is queued and reads the top 20 per pin, premium reads the top 20 in seconds, ultra reads the top 100. Defaults to standard. |
| `frequency` | weekly \| biweekly \| monthly | no | weekly, biweekly (every 2 weeks) or monthly (the first chosen weekday of each month). Defaults to weekly. |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday | no | Day of the week the campaign runs. Defaults to monday. |
| `hour` | integer | no | Hour of the day in time_zone, 0 to 23. Defaults to 9. |
| `time_zone` | string | no | IANA time zone of weekday and hour. Defaults to America/Sao_Paulo. |
| `language` | string | no | Two-letter search language. Default "en". |
| `center` | object | no | Centre of the grid, when it should not be the business: the pins are laid out around this point. It must be within 50 km of the business, or the call fails with center_too_far and charges nothing. Leave it out to centre the grid on the business. |
| `first_run` | now \| next_slot | no | now runs the first time at the next scheduler call; next_slot waits for the first weekday and hour. Default "now". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `keywords` | string[] |  |
| `size` | number | Pins per side of the square that holds the pins. |
| `pins` | any[][] \| null | Custom pins as [row, col] offsets. null for the full square. |
| `spacingKm` | number |  |
| `center` | object \| null | Centre the pins are laid out around. null to centre every grid on the business. |
| `center.latitude` | number |  |
| `center.longitude` | number |  |
| `level` | standard \| premium \| ultra |  |
| `frequency` | weekly \| biweekly \| monthly |  |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `hour` | number | Hour of the day, 0 to 23, in time_zone. |
| `timeZone` | string |  |
| `active` | boolean | false while paused. |
| `nextAt` | string | When the next run is due. |
| `creditsPerRun` | number | Sum over the keywords of the grid price for this shape and level, with any running discount. |
| `creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `lastRun` | object \| null | null before the first run. |
| `lastRun.at` | string \| null | When the last grid of that run finished. |
| `lastRun.status` | running \| ok \| partial \| balance \| failed | ok: every grid ran. partial: some failed. balance: skipped because the balance did not cover the whole run. running: grids still queued. |
| `lastRun.grids` | number |  |
| `lastRun.done` | number |  |
| `lastRun.credits` | number | Credits charged by that run. |
| `lastRun.average` | number \| null | Average rank over every pin of every grid of the run. A pin outside the top 20 counts as 21. |
| `lastRun.top3Percent` | number \| null | Share of the pins in the top 3, 0 to 100. |
| `lastRun.depth` | number \| null | Ranks searched at each pin: 20 at standard and premium, 100 at ultra. |
| `lastRun.arp` | number \| null | ARP over every grid of the run: the average rank at the pins where the business ranks within depth. |
| `lastRun.atrp` | number \| null | ATRP over every grid of the run: the average rank at every pin, where a pin outside depth counts as depth + 1. |
| `lastRun.solv` | number \| null | SoLV over every grid of the run: the share of pins in the top 3, 0 to 100. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"keywords":["dentist near me"]}' "https://openmapseo.com/api/account/v1/campaigns"
```

### `update_campaign`

Change a campaign: keywords, profile, grid shape, level, spacing, grid centre, frequency, weekday, hour or time zone. Fields left out keep their value; center null puts the grid back on the business. Changing the weekday, hour or frequency moves the next run to the new time.

- Scope: `run`
- REST: `POST /api/account/v1/campaigns/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Campaign id from list_campaigns. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `keywords` | string[] | no | 1 to 20 keywords. Each run makes one rank grid per keyword. |
| `size` | integer | no | Pins per side, 3 to 15. Defaults to 7. |
| `pins` | any[][] | no | Pins to measure, as [row, col] offsets from the business, each from -7 to 7. Must include [0, 0]. Leave it out for the full size x size square. |
| `spacing_km` | 0.5 \| 1 \| 2 \| 5 | no | Distance between neighbouring pins in km: 0.5, 1, 2 or 5. Defaults to 1. |
| `level` | standard \| premium \| ultra | no | standard is queued and reads the top 20 per pin, premium reads the top 20 in seconds, ultra reads the top 100. Defaults to standard. |
| `frequency` | weekly \| biweekly \| monthly | no | weekly, biweekly (every 2 weeks) or monthly (the first chosen weekday of each month). Defaults to weekly. |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday | no | Day of the week the campaign runs. Defaults to monday. |
| `hour` | integer | no | Hour of the day in time_zone, 0 to 23. Defaults to 9. |
| `time_zone` | string | no | IANA time zone of weekday and hour. Defaults to America/Sao_Paulo. |
| `language` | string | no | Two-letter search language. |
| `center` | object \| null | no |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `keywords` | string[] |  |
| `size` | number | Pins per side of the square that holds the pins. |
| `pins` | any[][] \| null | Custom pins as [row, col] offsets. null for the full square. |
| `spacingKm` | number |  |
| `center` | object \| null | Centre the pins are laid out around. null to centre every grid on the business. |
| `center.latitude` | number |  |
| `center.longitude` | number |  |
| `level` | standard \| premium \| ultra |  |
| `frequency` | weekly \| biweekly \| monthly |  |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `hour` | number | Hour of the day, 0 to 23, in time_zone. |
| `timeZone` | string |  |
| `active` | boolean | false while paused. |
| `nextAt` | string | When the next run is due. |
| `creditsPerRun` | number | Sum over the keywords of the grid price for this shape and level, with any running discount. |
| `creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `lastRun` | object \| null | null before the first run. |
| `lastRun.at` | string \| null | When the last grid of that run finished. |
| `lastRun.status` | running \| ok \| partial \| balance \| failed | ok: every grid ran. partial: some failed. balance: skipped because the balance did not cover the whole run. running: grids still queued. |
| `lastRun.grids` | number |  |
| `lastRun.done` | number |  |
| `lastRun.credits` | number | Credits charged by that run. |
| `lastRun.average` | number \| null | Average rank over every pin of every grid of the run. A pin outside the top 20 counts as 21. |
| `lastRun.top3Percent` | number \| null | Share of the pins in the top 3, 0 to 100. |
| `lastRun.depth` | number \| null | Ranks searched at each pin: 20 at standard and premium, 100 at ultra. |
| `lastRun.arp` | number \| null | ARP over every grid of the run: the average rank at the pins where the business ranks within depth. |
| `lastRun.atrp` | number \| null | ATRP over every grid of the run: the average rank at every pin, where a pin outside depth counts as depth + 1. |
| `lastRun.solv` | number \| null | SoLV over every grid of the run: the share of pins in the top 3, 0 to 100. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/campaigns/ID"
```

### `pause_campaign`

Pause a campaign. Grids still queued for it are cancelled and nothing more is charged until it is resumed. The history stays.

- Scope: `write`
- REST: `POST /api/account/v1/campaigns/{id}/pause`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Campaign id from list_campaigns. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `keywords` | string[] |  |
| `size` | number | Pins per side of the square that holds the pins. |
| `pins` | any[][] \| null | Custom pins as [row, col] offsets. null for the full square. |
| `spacingKm` | number |  |
| `center` | object \| null | Centre the pins are laid out around. null to centre every grid on the business. |
| `center.latitude` | number |  |
| `center.longitude` | number |  |
| `level` | standard \| premium \| ultra |  |
| `frequency` | weekly \| biweekly \| monthly |  |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `hour` | number | Hour of the day, 0 to 23, in time_zone. |
| `timeZone` | string |  |
| `active` | boolean | false while paused. |
| `nextAt` | string | When the next run is due. |
| `creditsPerRun` | number | Sum over the keywords of the grid price for this shape and level, with any running discount. |
| `creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `lastRun` | object \| null | null before the first run. |
| `lastRun.at` | string \| null | When the last grid of that run finished. |
| `lastRun.status` | running \| ok \| partial \| balance \| failed | ok: every grid ran. partial: some failed. balance: skipped because the balance did not cover the whole run. running: grids still queued. |
| `lastRun.grids` | number |  |
| `lastRun.done` | number |  |
| `lastRun.credits` | number | Credits charged by that run. |
| `lastRun.average` | number \| null | Average rank over every pin of every grid of the run. A pin outside the top 20 counts as 21. |
| `lastRun.top3Percent` | number \| null | Share of the pins in the top 3, 0 to 100. |
| `lastRun.depth` | number \| null | Ranks searched at each pin: 20 at standard and premium, 100 at ultra. |
| `lastRun.arp` | number \| null | ARP over every grid of the run: the average rank at the pins where the business ranks within depth. |
| `lastRun.atrp` | number \| null | ATRP over every grid of the run: the average rank at every pin, where a pin outside depth counts as depth + 1. |
| `lastRun.solv` | number \| null | SoLV over every grid of the run: the share of pins in the top 3, 0 to 100. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/campaigns/ID/pause"
```

### `resume_campaign`

Resume a paused campaign. The next run is the next chosen weekday and hour; missed runs are not made up.

- Scope: `run`
- REST: `POST /api/account/v1/campaigns/{id}/resume`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Campaign id from list_campaigns. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `keywords` | string[] |  |
| `size` | number | Pins per side of the square that holds the pins. |
| `pins` | any[][] \| null | Custom pins as [row, col] offsets. null for the full square. |
| `spacingKm` | number |  |
| `center` | object \| null | Centre the pins are laid out around. null to centre every grid on the business. |
| `center.latitude` | number |  |
| `center.longitude` | number |  |
| `level` | standard \| premium \| ultra |  |
| `frequency` | weekly \| biweekly \| monthly |  |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `hour` | number | Hour of the day, 0 to 23, in time_zone. |
| `timeZone` | string |  |
| `active` | boolean | false while paused. |
| `nextAt` | string | When the next run is due. |
| `creditsPerRun` | number | Sum over the keywords of the grid price for this shape and level, with any running discount. |
| `creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `lastRun` | object \| null | null before the first run. |
| `lastRun.at` | string \| null | When the last grid of that run finished. |
| `lastRun.status` | running \| ok \| partial \| balance \| failed | ok: every grid ran. partial: some failed. balance: skipped because the balance did not cover the whole run. running: grids still queued. |
| `lastRun.grids` | number |  |
| `lastRun.done` | number |  |
| `lastRun.credits` | number | Credits charged by that run. |
| `lastRun.average` | number \| null | Average rank over every pin of every grid of the run. A pin outside the top 20 counts as 21. |
| `lastRun.top3Percent` | number \| null | Share of the pins in the top 3, 0 to 100. |
| `lastRun.depth` | number \| null | Ranks searched at each pin: 20 at standard and premium, 100 at ultra. |
| `lastRun.arp` | number \| null | ARP over every grid of the run: the average rank at the pins where the business ranks within depth. |
| `lastRun.atrp` | number \| null | ATRP over every grid of the run: the average rank at every pin, where a pin outside depth counts as depth + 1. |
| `lastRun.solv` | number \| null | SoLV over every grid of the run: the share of pins in the top 3, 0 to 100. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/campaigns/ID/resume"
```

### `delete_campaign`

Delete a campaign and its queued grids. Grids it already made stay in list_grids.

- Scope: `write`
- REST: `POST /api/account/v1/campaigns/{id}/delete`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Campaign id from list_campaigns. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `deleted` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/campaigns/ID/delete"
```

### `run_campaign_now`

Run every keyword of a campaign now, outside its schedule. Each run makes and charges one rank grid per keyword: standard costs 1 credit for every 3 pins, rounded up once per grid (7 x 7 is 17), premium 2 and ultra 4 credits per pin. These are regular prices; a launch discount may lower them, and get_credits has the price in force. creditsPerRun is the sum for all keywords. Refused with insufficient_credits when the balance does not cover the whole run. Grids that do not finish within this call keep running at the next scheduler call. Send idempotency_key so a retry cannot run it twice.

- Scope: `run`
- REST: `POST /api/account/v1/campaigns/{id}/run`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Campaign id from list_campaigns. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `campaign` | object |  |
| `campaign.id` | string |  |
| `campaign.profile` | object |  |
| `campaign.profile.id` | string |  |
| `campaign.profile.name` | string |  |
| `campaign.keywords` | string[] |  |
| `campaign.size` | number | Pins per side of the square that holds the pins. |
| `campaign.pins` | any[][] \| null | Custom pins as [row, col] offsets. null for the full square. |
| `campaign.spacingKm` | number |  |
| `campaign.center` | object \| null | Centre the pins are laid out around. null to centre every grid on the business. |
| `campaign.center.latitude` | number |  |
| `campaign.center.longitude` | number |  |
| `campaign.level` | standard \| premium \| ultra |  |
| `campaign.frequency` | weekly \| biweekly \| monthly |  |
| `campaign.weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `campaign.hour` | number | Hour of the day, 0 to 23, in time_zone. |
| `campaign.timeZone` | string |  |
| `campaign.active` | boolean | false while paused. |
| `campaign.nextAt` | string | When the next run is due. |
| `campaign.creditsPerRun` | number | Sum over the keywords of the grid price for this shape and level, with any running discount. |
| `campaign.creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `campaign.lastRun` | object \| null | null before the first run. |
| `campaign.lastRun.at` | string \| null | When the last grid of that run finished. |
| `campaign.lastRun.status` | running \| ok \| partial \| balance \| failed | ok: every grid ran. partial: some failed. balance: skipped because the balance did not cover the whole run. running: grids still queued. |
| `campaign.lastRun.grids` | number |  |
| `campaign.lastRun.done` | number |  |
| `campaign.lastRun.credits` | number | Credits charged by that run. |
| `campaign.lastRun.average` | number \| null | Average rank over every pin of every grid of the run. A pin outside the top 20 counts as 21. |
| `campaign.lastRun.top3Percent` | number \| null | Share of the pins in the top 3, 0 to 100. |
| `campaign.lastRun.depth` | number \| null | Ranks searched at each pin: 20 at standard and premium, 100 at ultra. |
| `campaign.lastRun.arp` | number \| null | ARP over every grid of the run: the average rank at the pins where the business ranks within depth. |
| `campaign.lastRun.atrp` | number \| null | ATRP over every grid of the run: the average rank at every pin, where a pin outside depth counts as depth + 1. |
| `campaign.lastRun.solv` | number \| null | SoLV over every grid of the run: the share of pins in the top 3, 0 to 100. |
| `runs` | object[] |  |
| `runs[].keyword` | string |  |
| `runs[].status` | pending \| running \| done \| skipped_balance \| failed \| cancelled | pending and running finish at a later scheduler call. |
| `runs[].gridId` | string \| null | Grid id for get_grid once done. |
| `runs[].credits` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/campaigns/ID/run"
```

### `list_keywords`

The keywords the account already follows for a profile: keywords with rank grids, keywords with organic rank readings, and keywords on a tracking schedule.

- Scope: `read`
- REST: `GET /api/account/v1/keywords`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `keywords` | object[] |  |
| `keywords[].keyword` | string |  |
| `keywords[].grid` | object \| null | Latest rank grid of the keyword. |
| `keywords[].grid.id` | string |  |
| `keywords[].grid.size` | number |  |
| `keywords[].grid.level` | standard \| premium \| ultra | Reading level: standard and premium read the top 20 per pin, ultra reads the top 100. |
| `keywords[].grid.nearbyAverage` | number |  |
| `keywords[].grid.inTop3` | number |  |
| `keywords[].grid.top3Percent` | number | Share of the pins where the business is in the top 3, 0 to 100. |
| `keywords[].grid.readAt` | string | ISO 8601 date and time, UTC. |
| `keywords[].organicRank` | object \| null | Latest organic rank reading. |
| `keywords[].organicRank.rank` | number \| null |  |
| `keywords[].organicRank.best` | number \| null |  |
| `keywords[].organicRank.country` | string |  |
| `keywords[].organicRank.device` | desktop \| mobile |  |
| `keywords[].organicRank.readAt` | string | ISO 8601 date and time, UTC. |
| `keywords[].tracking` | object \| null | Grid campaign schedule of the keyword. |
| `keywords[].tracking.frequency` | weekly \| biweekly \| monthly |  |
| `keywords[].tracking.active` | boolean |  |
| `keywords[].tracking.nextAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/keywords"
```

### `research_keywords`

Research keywords for a service or product: monthly searches, 12-month trend, cost per click and ad competition. market local searches the city of a profile; market online searches a whole country, for an online store, and needs country but no profile. When unsure which one fits, ask the user before the call. Costs the localKeywords price in get_credits. Repeating it the same day is free; a failed or empty one is refunded. Daily limit per account. more finds up to 400 related keywords and is expensive (moreKeywords price): offer it with the price, and use it only when the user agrees.

- Scope: `run`
- REST: `POST /api/account/v1/keywords/research`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `service` | string | yes | What the business sells, for example dog grooming or running shoes. |
| `market` | local \| online | no |  Default "local". |
| `country` | string | no | Two-letter code, for example BR. Only with market online, and required there. |
| `synonyms` | string[] | no | Other names customers use for it. Default []. |
| `neighborhoods` | string[] | no | Only with market local. Omit to use the one in the profile's address. |
| `more` | boolean | no | After the same research ran without it. Fewer than 20 new keywords are refunded. Default false. |
| `offset` | integer | no | Only with more: terms to skip, 100 per answer. Later pages are free. Default 0. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `market` | local \| online |  |
| `city` | string \| null | null with market online. |
| `country` | string \| null | null with market local. |
| `service` | string |  |
| `creditsCharged` | number | Credits taken by this call. 0 when the same research already ran today. |
| `volumeLevel` | country \| city | Whether the volumes are for the whole country or for the city. |
| `relatedTotal` | number \| null | Keywords found by more, of which terms has one page. null without more. |
| `terms` | object[] |  |
| `terms[].text` | string |  |
| `terms[].origin` | variation \| google_idea \| related |  |
| `terms[].localIntent` | boolean |  |
| `terms[].monthlySearches` | number \| null | null when the term has too few searches to measure. |
| `terms[].trend` | object \| null |  |
| `terms[].trend.months` | number[] | Searches of the last 12 months, oldest first. |
| `terms[].trend.direction` | up \| down \| stable |  |
| `terms[].trend.changePercent` | number \| null |  |
| `terms[].trend.peakMonth` | number | Month of the year with the most searches, 1 to 12. |
| `terms[].adCompetition` | low \| medium \| high \| no_data |  |
| `terms[].cpc` | number \| null | Average cost per click in US dollars. |
| `terms[].intent` | buy \| compare \| learn \| broad | What the words say about the searcher; broad when they give no clue. |
| `terms[].goodForGrid` | boolean | true when the term suits a rank grid. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"service":"teeth whitening"}' "https://openmapseo.com/api/account/v1/keywords/research"
```

### `get_rankings`

Organic Google rank of a profile's website for each keyword read so far, with the page that ranks, the best rank seen, the history and the sites ahead.

- Scope: `read`
- REST: `GET /api/account/v1/rankings`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `domain` | string \| null | Domain of the profile's website. |
| `configured` | boolean | false when this server cannot run new rank reads. |
| `creditsPerKeyword` | number |  |
| `latest` | object | Input of the latest run. |
| `latest.keywords` | string[] |  |
| `latest.country` | string \| null |  |
| `latest.device` | desktop \| mobile \| null |  |
| `rows` | object[] |  |
| `rows[].keyword` | string |  |
| `rows[].country` | string |  |
| `rows[].device` | desktop \| mobile |  |
| `rows[].readAt` | string | ISO 8601 date and time, UTC. |
| `rows[].rank` | number \| null | null when the website is outside the results read. |
| `rows[].previousRank` | number \| null |  |
| `rows[].bestRank` | number \| null |  |
| `rows[].url` | string \| null | Page of the website that ranks. |
| `rows[].title` | string \| null |  |
| `rows[].ahead` | object[] | Sites that rank above the website. |
| `rows[].ahead[].domain` | string |  |
| `rows[].ahead[].rank` | number |  |
| `rows[].history` | object[] |  |
| `rows[].history[].readAt` | string | ISO 8601 date and time, UTC. |
| `rows[].history[].rank` | number \| null |  |
| `runs` | object[] |  |
| `runs[].readAt` | string | ISO 8601 date and time, UTC. |
| `runs[].country` | string |  |
| `runs[].device` | desktop \| mobile |  |
| `runs[].keywords` | number |  |
| `runs[].found` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/rankings"
```

### `run_rankings`

Read the organic Google rank of a profile's website for up to 10 keywords. Costs 3 credits per keyword; keywords that fail are returned. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Read the result with get_rankings.

- Scope: `run`
- REST: `POST /api/account/v1/rankings`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `keywords` | string[] | yes |  |
| `country` | string | yes | Two-letter country code, for example BR or US. |
| `device` | desktop \| mobile | no |  Default "desktop". |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `read` | number | Keywords read. |
| `failed` | number | Keywords that failed and were not charged. |
| `found` | number | Keywords where the website ranks. |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"keywords":["dentist near me"],"country":"US"}' "https://openmapseo.com/api/account/v1/rankings"
```

### `get_ai_overview`

AI answer checks of a profile: for each search and engine, whether an AI answer showed up, whether the business was cited, and whether its website was a source.

- Scope: `read`
- REST: `GET /api/account/v1/ai-overview`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `configured` | boolean | false when this server cannot run new checks. |
| `creditsPerCheck` | number | Price of one search on Google's AI answer, AI Mode, ChatGPT or Gemini. |
| `creditsPerEngine` | map | Price of one search on each engine, with any running discount. |
| `latest` | object | Input of the latest run. |
| `latest.searches` | string[] |  |
| `latest.engines` | string[] |  |
| `latest.country` | string \| null |  |
| `rows` | object[] |  |
| `rows[].search` | string |  |
| `rows[].engine` | google \| ai_mode \| chatgpt \| gemini \| claude \| perplexity |  |
| `rows[].readAt` | string | ISO 8601 date and time, UTC. |
| `rows[].hasAnswer` | boolean |  |
| `rows[].text` | string | The AI answer, empty when there was none. |
| `rows[].cited` | boolean | true when the answer names the business. |
| `rows[].siteIsSource` | boolean | true when the answer links to the profile's website. |
| `rows[].sources` | object[] |  |
| `rows[].sources[].domain` | string |  |
| `rows[].sources[].url` | string \| null |  |
| `rows[].sources[].title` | string \| null |  |
| `rows[].others` | string[] | Other businesses the answer names. |
| `rows[].position` | number \| null | Position of the business among the businesses the answer names; null when not named or read before positions were kept. |
| `rows[].sentiment` | positive \| neutral \| negative \| null | Tone of the sentence that names the business, read with a word list. |
| `rows[].mentions` | string[] | Businesses the answer names, matched against the profile's competitors and Maps results, in order. |
| `shareOfVoice` | object[] | Businesses named across these answers, ranked by share, the profile included. |
| `shareOfVoice[].name` | string |  |
| `shareOfVoice[].answers` | number |  |
| `shareOfVoice[].percent` | number |  |
| `shareOfVoice[].you` | boolean |  |
| `runs` | object[] |  |
| `runs[].readAt` | string | ISO 8601 date and time, UTC. |
| `runs[].checked` | number |  |
| `runs[].cited` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/ai-overview"
```

### `run_ai_overview`

Check whether AI answers cite a profile for up to 5 searches on the chosen engines. Costs 2 credits per search on Google's AI answer, AI Mode, ChatGPT and Gemini; Claude takes 8 credits and Perplexity 3 credits per search. Checks that fail are returned. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Read the result with get_ai_overview.

- Scope: `run`
- REST: `POST /api/account/v1/ai-overview`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `searches` | string[] | yes |  |
| `engines` | google \| ai_mode \| chatgpt \| gemini \| claude \| perplexity[] | no |  Default ["google"]. |
| `country` | string | yes | Two-letter country code, for example BR or US. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `checked` | number |  |
| `failed` | number | Checks that failed and were not charged. |
| `cited` | number | Checks where the business was cited. |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"searches":["best dentist in Austin"],"country":"US"}' "https://openmapseo.com/api/account/v1/ai-overview"
```

### `get_domain`

The latest domain analysis: organic traffic and keywords, top pages, authority and backlinks, plus the history and the domains analysed recently. Omit domain for the latest one.

- Scope: `read`
- REST: `GET /api/account/v1/domain`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `domain` | string | no | A domain analysed before, for example example.com. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profileDomain` | string \| null |  |
| `profileCountry` | string \| null |  |
| `configured` | boolean | false when this server cannot run new analyses. |
| `credits` | number | What run_domain_analysis costs when both parts are read. |
| `current` | object \| null |  |
| `current.domain` | string |  |
| `current.country` | string |  |
| `current.readAt` | string | ISO 8601 date and time, UTC. |
| `current.overview` | object \| null | null when this part could not be read. |
| `current.overview.organic` | object |  |
| `current.overview.organic.traffic` | number | Estimated organic visits per month. |
| `current.overview.organic.keywords` | number |  |
| `current.overview.organic.top3` | number |  |
| `current.overview.organic.top10` | number |  |
| `current.overview.organic.usdValue` | number | What the organic traffic would cost in ads, in US dollars per month. |
| `current.overview.organic.newKeywords` | number |  |
| `current.overview.organic.lostKeywords` | number |  |
| `current.overview.organic.paidKeywords` | number |  |
| `current.overview.pages` | object[] |  |
| `current.overview.pages[].url` | string |  |
| `current.overview.pages[].traffic` | number |  |
| `current.overview.pages[].keywords` | number |  |
| `current.overview.pages[].top3` | number |  |
| `current.backlinks` | object \| null | null when this part could not be read. |
| `current.backlinks.authority` | number | 0 to 100. |
| `current.backlinks.backlinks` | number |  |
| `current.backlinks.domains` | number | Referring domains. |
| `current.backlinks.nofollowDomains` | number |  |
| `current.backlinks.broken` | number |  |
| `current.backlinks.spam` | number \| null |  |
| `current.backlinks.since` | string \| null |  |
| `current.backlinks.items` | object[] |  |
| `current.backlinks.items[].domain` | string |  |
| `current.backlinks.items[].url` | string |  |
| `current.backlinks.items[].target` | string |  |
| `current.backlinks.items[].anchor` | string |  |
| `current.backlinks.items[].dofollow` | boolean |  |
| `current.backlinks.items[].strength` | number \| null |  |
| `current.backlinks.items[].firstSeen` | string \| null |  |
| `current.backlinks.items[].spam` | number \| null |  |
| `current.backlinksUnavailable` | boolean | true when this server cannot read backlinks. |
| `history` | object[] |  |
| `history[].readAt` | string | ISO 8601 date and time, UTC. |
| `history[].traffic` | number \| null |  |
| `history[].keywords` | number \| null |  |
| `history[].authority` | number \| null |  |
| `history[].referringDomains` | number \| null |  |
| `recent` | object[] |  |
| `recent[].domain` | string |  |
| `recent[].readAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/domain"
```

### `run_domain_analysis`

Analyse any domain: organic overview (7 credits) and backlinks (15 credits). These are regular prices; a launch discount may lower them, and get_credits has the price in force. A part that cannot be read is not charged: overviewRead and backlinksRead say which parts were read. The analysis is stored under the profile; read it with get_domain.

- Scope: `run`
- REST: `POST /api/account/v1/domain`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `domain` | string | yes | Domain or address, for example example.com. |
| `country` | string | yes | Two-letter country code, for example BR or US. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `domain` | string |  |
| `overviewRead` | boolean | true when the organic overview was read and charged. |
| `backlinksRead` | boolean | true when the backlinks were read and charged. |
| `backlinksUnavailable` | boolean | true when this server cannot read backlinks. |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"domain":"example.com","country":"US"}' "https://openmapseo.com/api/account/v1/domain"
```

### `get_keyword_gap`

The latest keyword gap of a profile: keywords a competitor's website ranks for and the profile's website does not. Also lists the competitors that can be compared, taken from the latest competitor read.

- Scope: `read`
- REST: `GET /api/account/v1/keyword-gap`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `available` | boolean | false when this server cannot run a keyword gap. |
| `credits` | number | What run_keyword_gap costs. |
| `yourDomain` | string \| null |  |
| `competitors` | object[] |  |
| `competitors[].placeId` | string | Pass it to run_keyword_gap as competitor_place_id. |
| `competitors[].name` | string |  |
| `competitors[].rank` | number |  |
| `competitors[].domain` | string |  |
| `latest` | object \| null |  |
| `latest.readAt` | string | ISO 8601 date and time, UTC. |
| `latest.yourDomain` | string |  |
| `latest.competitorDomain` | string |  |
| `latest.competitorName` | string |  |
| `latest.country` | string |  |
| `latest.total` | number | Keywords the competitor ranks for and the profile's website does not. |
| `latest.keywords` | object[] |  |
| `latest.keywords[].keyword` | string |  |
| `latest.keywords[].volume` | number \| null |  |
| `latest.keywords[].cpc` | number \| null |  |
| `latest.keywords[].difficulty` | number \| null |  |
| `latest.keywords[].rank` | number \| null | Rank of the competitor. |
| `latest.keywords[].url` | string \| null |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/keyword-gap"
```

### `run_keyword_gap`

Compare a profile's website with one competitor's website and list the keywords the competitor ranks for. Costs 5 credits. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Run run_competitors first; get_keyword_gap lists the competitors.

- Scope: `run`
- REST: `POST /api/account/v1/keyword-gap`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `competitor_place_id` | string | yes | placeId of a competitor from get_keyword_gap. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `creditsCharged` | number | Credits taken by this call. 0 when the idempotency_key was already used. |
| `repeated` | boolean | true when this idempotency_key was used before and nothing was charged. |
| `yourDomain` | string |  |
| `competitorDomain` | string |  |
| `competitorName` | string |  |
| `country` | string |  |
| `total` | number | Keywords the competitor ranks for and the profile's website does not. |
| `keywords` | object[] |  |
| `keywords[].keyword` | string |  |
| `keywords[].volume` | number \| null |  |
| `keywords[].cpc` | number \| null |  |
| `keywords[].difficulty` | number \| null |  |
| `keywords[].rank` | number \| null | Rank of the competitor. |
| `keywords[].url` | string \| null |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"competitor_place_id":"ChIJN1t_tDeuEmsRUsoyG83frY4"}' "https://openmapseo.com/api/account/v1/keyword-gap"
```

### `list_ai_visibility_schedules`

Scheduled AI visibility checks of the account: searches, engines, frequency, next run, price per run, monthly estimate and the history of runs with the trend.

- Scope: `read`
- REST: `GET /api/account/v1/ai-overview/schedules`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Only the schedule of this profile. Omit for every profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `schedules` | object[] |  |
| `schedules[].id` | string |  |
| `schedules[].profile` | object |  |
| `schedules[].profile.id` | string |  |
| `schedules[].profile.name` | string |  |
| `schedules[].searches` | string[] |  |
| `schedules[].engines` | (google \| ai_mode \| chatgpt \| gemini \| claude \| perplexity)[] |  |
| `schedules[].country` | BR \| PT \| PY \| AR \| MX \| ES \| US |  |
| `schedules[].frequency` | weekly \| monthly |  |
| `schedules[].weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `schedules[].hour` | number | Hour of the day, 0 to 23, in timeZone. |
| `schedules[].timeZone` | string |  |
| `schedules[].active` | boolean | false while paused. |
| `schedules[].nextAt` | string | When the next run is due. |
| `schedules[].lastAt` | string \| null | ISO 8601 date and time, UTC. |
| `schedules[].lastStatus` | ok \| partial \| balance \| failed \| no_profile \| null | ok: every answer read. partial: some lookups failed and were not charged. balance: skipped, the balance did not cover the run. failed: nothing was charged. |
| `schedules[].creditsPerRun` | number | Price of one run with any running discount, the AI grid included. |
| `schedules[].creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `schedules[].grid` | object \| null | AI grid each run also reads; null when none. Its runs show in list_ai_grids with scheduled true. |
| `schedules[].grid.prompt` | string |  |
| `schedules[].grid.engines` | (google \| ai_mode)[] |  |
| `schedules[].grid.size` | integer |  |
| `schedules[].grid.spacing_km` | number |  |
| `schedules[].history` | object[] | Scheduled and run-now runs, newest first, up to 24. |
| `schedules[].history[].at` | string | ISO 8601 date and time, UTC. |
| `schedules[].history[].checked` | number | Answers read. |
| `schedules[].history[].cited` | number | Answers that named the business. |
| `schedules[].history[].percent` | number \| null | cited / checked, 0 to 100. |
| `schedules[].history[].change` | number \| null | Points up or down from the run before. null for the first run. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/ai-overview/schedules"
```

### `save_ai_visibility_schedule`

Create or change the AI visibility schedule of a profile: up to 5 searches asked weekly or monthly on the chosen engines. One schedule per profile. Each run asks every search on every engine and costs 2 credits per search on Google's AI answer, AI Mode, ChatGPT and Gemini, 8 credits on Claude and 3 credits on Perplexity, the same as run_ai_overview. These are regular prices; a launch discount may lower them, and get_credits has the price in force. A run the balance does not cover is skipped. Changing the day, hour or frequency moves the next run.

- Scope: `run`
- REST: `POST /api/account/v1/ai-overview/schedules`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `searches` | string[] | yes |  |
| `engines` | google \| ai_mode \| chatgpt \| gemini \| claude \| perplexity[] | no |  Default ["google"]. |
| `country` | BR \| PT \| PY \| AR \| MX \| ES \| US | no | Search country. Default "US". |
| `frequency` | weekly \| monthly | no | weekly, or monthly on the first chosen weekday of each month. Default "weekly". |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday | no |  Default "monday". |
| `hour` | integer | no | Hour of the day in time_zone, 0 to 23. Default 9. |
| `time_zone` | string | no | IANA time zone of weekday and hour. Defaults to America/Sao_Paulo. |
| `grid` | object \| null | no | AI grid to read on every run, priced at 2 credits per point and engine on top of the checks. null removes it; leave it out to keep the current one. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `searches` | string[] |  |
| `engines` | (google \| ai_mode \| chatgpt \| gemini \| claude \| perplexity)[] |  |
| `country` | BR \| PT \| PY \| AR \| MX \| ES \| US |  |
| `frequency` | weekly \| monthly |  |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `hour` | number | Hour of the day, 0 to 23, in timeZone. |
| `timeZone` | string |  |
| `active` | boolean | false while paused. |
| `nextAt` | string | When the next run is due. |
| `lastAt` | string \| null | ISO 8601 date and time, UTC. |
| `lastStatus` | ok \| partial \| balance \| failed \| no_profile \| null | ok: every answer read. partial: some lookups failed and were not charged. balance: skipped, the balance did not cover the run. failed: nothing was charged. |
| `creditsPerRun` | number | Price of one run with any running discount, the AI grid included. |
| `creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `grid` | object \| null | AI grid each run also reads; null when none. Its runs show in list_ai_grids with scheduled true. |
| `grid.prompt` | string |  |
| `grid.engines` | (google \| ai_mode)[] |  |
| `grid.size` | integer |  |
| `grid.spacing_km` | number |  |
| `history` | object[] | Scheduled and run-now runs, newest first, up to 24. |
| `history[].at` | string | ISO 8601 date and time, UTC. |
| `history[].checked` | number | Answers read. |
| `history[].cited` | number | Answers that named the business. |
| `history[].percent` | number \| null | cited / checked, 0 to 100. |
| `history[].change` | number \| null | Points up or down from the run before. null for the first run. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"searches":["best dentist in Austin"]}' "https://openmapseo.com/api/account/v1/ai-overview/schedules"
```

### `pause_ai_visibility_schedule`

Pause the AI visibility schedule of a profile. Nothing more is charged until it is resumed. The history stays.

- Scope: `write`
- REST: `POST /api/account/v1/ai-overview/schedules/pause`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `searches` | string[] |  |
| `engines` | (google \| ai_mode \| chatgpt \| gemini \| claude \| perplexity)[] |  |
| `country` | BR \| PT \| PY \| AR \| MX \| ES \| US |  |
| `frequency` | weekly \| monthly |  |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `hour` | number | Hour of the day, 0 to 23, in timeZone. |
| `timeZone` | string |  |
| `active` | boolean | false while paused. |
| `nextAt` | string | When the next run is due. |
| `lastAt` | string \| null | ISO 8601 date and time, UTC. |
| `lastStatus` | ok \| partial \| balance \| failed \| no_profile \| null | ok: every answer read. partial: some lookups failed and were not charged. balance: skipped, the balance did not cover the run. failed: nothing was charged. |
| `creditsPerRun` | number | Price of one run with any running discount, the AI grid included. |
| `creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `grid` | object \| null | AI grid each run also reads; null when none. Its runs show in list_ai_grids with scheduled true. |
| `grid.prompt` | string |  |
| `grid.engines` | (google \| ai_mode)[] |  |
| `grid.size` | integer |  |
| `grid.spacing_km` | number |  |
| `history` | object[] | Scheduled and run-now runs, newest first, up to 24. |
| `history[].at` | string | ISO 8601 date and time, UTC. |
| `history[].checked` | number | Answers read. |
| `history[].cited` | number | Answers that named the business. |
| `history[].percent` | number \| null | cited / checked, 0 to 100. |
| `history[].change` | number \| null | Points up or down from the run before. null for the first run. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/ai-overview/schedules/pause"
```

### `resume_ai_visibility_schedule`

Resume a paused AI visibility schedule. The next run is the next chosen weekday and hour; missed runs are not made up.

- Scope: `run`
- REST: `POST /api/account/v1/ai-overview/schedules/resume`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `searches` | string[] |  |
| `engines` | (google \| ai_mode \| chatgpt \| gemini \| claude \| perplexity)[] |  |
| `country` | BR \| PT \| PY \| AR \| MX \| ES \| US |  |
| `frequency` | weekly \| monthly |  |
| `weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `hour` | number | Hour of the day, 0 to 23, in timeZone. |
| `timeZone` | string |  |
| `active` | boolean | false while paused. |
| `nextAt` | string | When the next run is due. |
| `lastAt` | string \| null | ISO 8601 date and time, UTC. |
| `lastStatus` | ok \| partial \| balance \| failed \| no_profile \| null | ok: every answer read. partial: some lookups failed and were not charged. balance: skipped, the balance did not cover the run. failed: nothing was charged. |
| `creditsPerRun` | number | Price of one run with any running discount, the AI grid included. |
| `creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `grid` | object \| null | AI grid each run also reads; null when none. Its runs show in list_ai_grids with scheduled true. |
| `grid.prompt` | string |  |
| `grid.engines` | (google \| ai_mode)[] |  |
| `grid.size` | integer |  |
| `grid.spacing_km` | number |  |
| `history` | object[] | Scheduled and run-now runs, newest first, up to 24. |
| `history[].at` | string | ISO 8601 date and time, UTC. |
| `history[].checked` | number | Answers read. |
| `history[].cited` | number | Answers that named the business. |
| `history[].percent` | number \| null | cited / checked, 0 to 100. |
| `history[].change` | number \| null | Points up or down from the run before. null for the first run. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/ai-overview/schedules/resume"
```

### `run_ai_visibility_schedule_now`

Run the AI visibility schedule of a profile now, outside its timing; the next scheduled run stays. Each run asks every search on every engine and costs 2 credits per search on Google's AI answer, AI Mode, ChatGPT and Gemini, 8 credits on Claude and 3 credits on Perplexity, the same as run_ai_overview. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Refused with insufficient_credits when the balance does not cover the run. Send idempotency_key so a retry cannot run it twice.

- Scope: `run`
- REST: `POST /api/account/v1/ai-overview/schedules/run`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `schedule` | object |  |
| `schedule.id` | string |  |
| `schedule.profile` | object |  |
| `schedule.profile.id` | string |  |
| `schedule.profile.name` | string |  |
| `schedule.searches` | string[] |  |
| `schedule.engines` | (google \| ai_mode \| chatgpt \| gemini \| claude \| perplexity)[] |  |
| `schedule.country` | BR \| PT \| PY \| AR \| MX \| ES \| US |  |
| `schedule.frequency` | weekly \| monthly |  |
| `schedule.weekday` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday |  |
| `schedule.hour` | number | Hour of the day, 0 to 23, in timeZone. |
| `schedule.timeZone` | string |  |
| `schedule.active` | boolean | false while paused. |
| `schedule.nextAt` | string | When the next run is due. |
| `schedule.lastAt` | string \| null | ISO 8601 date and time, UTC. |
| `schedule.lastStatus` | ok \| partial \| balance \| failed \| no_profile \| null | ok: every answer read. partial: some lookups failed and were not charged. balance: skipped, the balance did not cover the run. failed: nothing was charged. |
| `schedule.creditsPerRun` | number | Price of one run with any running discount, the AI grid included. |
| `schedule.creditsPerMonth` | number | Estimated credits a month at this frequency. |
| `schedule.grid` | object \| null | AI grid each run also reads; null when none. Its runs show in list_ai_grids with scheduled true. |
| `schedule.grid.prompt` | string |  |
| `schedule.grid.engines` | (google \| ai_mode)[] |  |
| `schedule.grid.size` | integer |  |
| `schedule.grid.spacing_km` | number |  |
| `schedule.history` | object[] | Scheduled and run-now runs, newest first, up to 24. |
| `schedule.history[].at` | string | ISO 8601 date and time, UTC. |
| `schedule.history[].checked` | number | Answers read. |
| `schedule.history[].cited` | number | Answers that named the business. |
| `schedule.history[].percent` | number \| null | cited / checked, 0 to 100. |
| `schedule.history[].change` | number \| null | Points up or down from the run before. null for the first run. |
| `checked` | number |  |
| `failed` | number | Lookups that failed and were not charged. |
| `cited` | number |  |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/ai-overview/schedules/run"
```

### `delete_ai_visibility_schedule`

Delete the AI visibility schedule of a profile. Checks it already made stay in get_ai_overview.

- Scope: `write`
- REST: `POST /api/account/v1/ai-overview/schedules/delete`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profileId` | string |  |
| `deleted` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/ai-overview/schedules/delete"
```

### `run_ai_grid`

Ask one question from every point of a 3x3 or 5x5 grid around the business (or around center) on Google's AI answer and Google AI Mode, which take a map point, and store the share of AI voice, the position among the businesses named, the tone of the sentence that names the business and the other businesses named. Costs 2 credits per point and engine; lookups that fail are refunded. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Read the result with get_ai_grid.

- Scope: `run`
- REST: `POST /api/account/v1/ai-grid`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `prompt` | string | yes | The question, the way a customer would ask an AI assistant. |
| `engines` | google \| ai_mode[] | no |  Default ["ai_mode"]. |
| `size` | integer | no |  Default 3. |
| `spacing_km` | number | no |  Default 1. |
| `country` | BR \| PT \| PY \| AR \| MX \| ES \| US | no | Country and language of the answers. Default "US". |
| `center` | object | no | Centre of the grid, when it should not be the business: the pins are laid out around this point. It must be within 50 km of the business, or the call fails with center_too_far and charges nothing. Leave it out to centre the grid on the business. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `answers` | number |  |
| `failed` | number | Lookups that failed and were not charged. |
| `shareOfAiVoice` | number |  |
| `creditsCharged` | number |  |
| `repeated` | boolean |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"prompt":"example"}' "https://openmapseo.com/api/account/v1/ai-grid"
```

### `list_ai_grids`

AI grids read for a profile, newest first: question, engines, size, share of AI voice and date. Read one with get_ai_grid.

- Scope: `read`
- REST: `GET /api/account/v1/ai-grid`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `creditsPerPoint` | number | Price per point and engine, with any running discount. |
| `grids` | object[] |  |
| `grids[].id` | string |  |
| `grids[].prompt` | string |  |
| `grids[].engines` | (google \| ai_mode)[] |  |
| `grids[].size` | number |  |
| `grids[].shareOfAiVoice` | number |  |
| `grids[].answers` | number |  |
| `grids[].mentioned` | number |  |
| `grids[].readAt` | string | ISO 8601 date and time, UTC. |
| `grids[].scheduled` | boolean |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/ai-grid"
```

### `get_ai_grid`

One AI grid with every point and answer: share of AI voice overall and per engine, position, tone, the businesses named and their share. Omit id for the newest grid of the profile.

- Scope: `read`
- REST: `GET /api/account/v1/ai-grid/read`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | no | Grid id from list_ai_grids. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `grid` | object \| null | null when the profile has no AI grid yet. |
| `grid.id` | string |  |
| `grid.prompt` | string |  |
| `grid.engines` | (google \| ai_mode)[] |  |
| `grid.country` | BR \| PT \| PY \| AR \| MX \| ES \| US |  |
| `grid.size` | number | Points per side: 3 or 5. |
| `grid.spacingKm` | number |  |
| `grid.center` | object |  |
| `grid.center.latitude` | number |  |
| `grid.center.longitude` | number |  |
| `grid.readAt` | string | ISO 8601 date and time, UTC. |
| `grid.scheduled` | boolean | true when the AI visibility schedule ran it. |
| `grid.creditsCharged` | number |  |
| `grid.summary` | object |  |
| `grid.summary.answers` | number | Answers read (points times engines that answered). |
| `grid.summary.failed` | number | Lookups that failed and were not charged. |
| `grid.summary.mentioned` | number | Answers that name the business. |
| `grid.summary.shareOfAiVoice` | number | mentioned / answers, 0 to 100. |
| `grid.summary.byEngine` | object[] |  |
| `grid.summary.byEngine[].engine` | google \| ai_mode |  |
| `grid.summary.byEngine[].answers` | number |  |
| `grid.summary.byEngine[].mentioned` | number |  |
| `grid.summary.byEngine[].shareOfAiVoice` | number |  |
| `grid.summary.averagePosition` | number \| null | Average position among the businesses each answer names, over the answers that name the business. |
| `grid.summary.sentiment` | object | Tone of the sentence that names the business, read with a word list. |
| `grid.summary.sentiment.positive` | number |  |
| `grid.summary.sentiment.neutral` | number |  |
| `grid.summary.sentiment.negative` | number |  |
| `grid.summary.competitors` | object[] | Businesses the answers name, ranked by share of AI voice, the profile included. |
| `grid.summary.competitors[].name` | string |  |
| `grid.summary.competitors[].answers` | number | Answers that name this business. |
| `grid.summary.competitors[].percent` | number | Share of the answers read, 0 to 100. |
| `grid.summary.competitors[].you` | boolean | true for the profile's own business. |
| `grid.points` | object[] |  |
| `grid.points[].row` | number |  |
| `grid.points[].column` | number |  |
| `grid.points[].latitude` | number |  |
| `grid.points[].longitude` | number |  |
| `grid.points[].bestPosition` | number \| null | Best position of the business across engines at this point; null when no answer named it. |
| `grid.points[].mentioned` | number |  |
| `grid.points[].checked` | number |  |
| `grid.answers` | object[] |  |
| `grid.answers[].row` | number |  |
| `grid.answers[].column` | number |  |
| `grid.answers[].engine` | google \| ai_mode |  |
| `grid.answers[].ok` | boolean | false when the lookup failed and was refunded. |
| `grid.answers[].hasAnswer` | boolean |  |
| `grid.answers[].cited` | boolean |  |
| `grid.answers[].position` | number \| null |  |
| `grid.answers[].sentiment` | positive \| neutral \| negative \| null |  |
| `grid.answers[].sentence` | string \| null | The sentence that names the business. |
| `grid.answers[].mentions` | string[] | Other businesses the answer names, in order. |
| `grid.answers[].sources` | string[] | Domains the answer cites. |
| `grid.answers[].text` | string | The answer, cut at 1200 characters. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/ai-grid/read"
```

### `get_ai_prompts`

The saved list of questions people ask AI assistants for this profile, used as inputs for run_ai_overview, the AI visibility schedule and run_ai_grid.

- Scope: `read`
- REST: `GET /api/account/v1/ai-prompts`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `prompts` | string[] |  |
| `source` | ai \| manual \| null | ai when the list came from research_ai_prompts, manual after an edit; null when nothing is saved. |
| `updatedAt` | string \| null | ISO 8601 date and time, UTC. |
| `researchAvailable` | boolean | false when this server has no AI model for research_ai_prompts. |
| `creditsPerResearch` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/ai-prompts"
```

### `save_ai_prompts`

Replace the saved list of AI questions of a profile with up to 30 questions. Repeats and empty lines are dropped. Free.

- Scope: `write`
- REST: `POST /api/account/v1/ai-prompts`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `prompts` | string[] | yes |  |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `prompts` | string[] |  |
| `source` | ai \| manual \| null | ai when the list came from research_ai_prompts, manual after an edit; null when nothing is saved. |
| `updatedAt` | string \| null | ISO 8601 date and time, UTC. |
| `researchAvailable` | boolean | false when this server has no AI model for research_ai_prompts. |
| `creditsPerResearch` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"prompts":["example"]}' "https://openmapseo.com/api/account/v1/ai-prompts"
```

### `research_ai_prompts`

Write about 20 questions people ask AI assistants for this business, from its categories, services, city and tracked keywords, in the chosen language, and save them as the profile's list (replacing it). Costs 1 credit, the price of one AI draft; refunded when the model fails. These are regular prices; a launch discount may lower them, and get_credits has the price in force.

- Scope: `run`
- REST: `POST /api/account/v1/ai-prompts/research`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `language` | en \| pt-BR \| es | no | Language of the questions. Default "en". |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `prompts` | string[] |  |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/ai-prompts/research"
```

### `list_analyses`

The latest analyses of the account: review analysis, post analysis, category analysis and hotel reviews, with their status.

- Scope: `read`
- REST: `GET /api/account/v1/analyses`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `analyses` | object[] |  |
| `analyses[].id` | string |  |
| `analyses[].kind` | reviews \| posts \| hotel \| categories_keyword \| categories_profile |  |
| `analyses[].status` | running \| ready \| failed |  |
| `analyses[].credits` | number |  |
| `analyses[].createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/analyses"
```

### `get_analysis`

One analysis with its result. While the status is running, call again every few seconds: each call checks whether the data is ready. A failed analysis gives its credits back.

- Scope: `read`
- REST: `GET /api/account/v1/analyses/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Analysis id from run_analysis or list_analyses. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `kind` | reviews \| posts \| hotel \| categories_keyword \| categories_profile |  |
| `status` | running \| ready \| failed |  |
| `credits` | number |  |
| `createdAt` | string | ISO 8601 date and time, UTC. |
| `result` | object \| null | null until status is ready. The shape depends on kind: reviews, posts, hotel, or categories_keyword and categories_profile. |
| `result.name` | string \| null | When kind is reviews. |
| `result.rating` | number \| null | When kind is reviews. |
| `result.total` | number | When kind is reviews. Reviews the business has on Google. |
| `result.collected` | number | When kind is reviews. Reviews read for this analysis. |
| `result.byStars` | object | When kind is reviews. |
| `result.byStars.1` | number | When kind is reviews. |
| `result.byStars.2` | number | When kind is reviews. |
| `result.byStars.3` | number | When kind is reviews. |
| `result.byStars.4` | number | When kind is reviews. |
| `result.byStars.5` | number | When kind is reviews. |
| `result.byMonth` | object[] | When kind is reviews. |
| `result.byMonth[].month` | string | When kind is reviews. YYYY-MM. |
| `result.byMonth[].count` | number | When kind is reviews. |
| `result.byMonth[].average` | number | When kind is reviews. |
| `result.answered` | number | When kind is reviews. Reviews with an owner reply. |
| `result.medianReplyDays` | number \| null | When kind is reviews. |
| `result.withText` | number | When kind is reviews. |
| `result.localGuides` | number | When kind is reviews. |
| `result.withPhotos` | number | When kind is reviews. |
| `result.terms` | object[] | When kind is reviews. Words that come up most in the reviews. |
| `result.terms[].term` | string | When kind is reviews. |
| `result.terms[].count` | number | When kind is reviews. |
| `result.name` | string \| null | When kind is posts. |
| `result.total` | number | When kind is posts. |
| `result.byMonth` | object[] | When kind is posts. |
| `result.byMonth[].month` | string | When kind is posts. YYYY-MM. |
| `result.byMonth[].count` | number | When kind is posts. |
| `result.buttons` | object[] | When kind is posts. |
| `result.buttons[].label` | string | When kind is posts. Button text as shown on Google, or none. |
| `result.buttons[].count` | number | When kind is posts. |
| `result.withImage` | number | When kind is posts. |
| `result.daysSinceLastPost` | number \| null | When kind is posts. null when the business has no dated post. |
| `result.averageIntervalDays` | number \| null | When kind is posts. |
| `result.latest` | object[] | When kind is posts. |
| `result.latest[].date` | string \| null | When kind is posts. |
| `result.latest[].text` | string | When kind is posts. |
| `result.latest[].button` | string | When kind is posts. |
| `result.latest[].buttonUrl` | string \| null | When kind is posts. |
| `result.latest[].imageUrl` | string \| null | When kind is posts. |
| `result.latest[].link` | string \| null | When kind is posts. |
| `result.name` | string \| null | When kind is hotel. |
| `result.stars` | number \| null | When kind is hotel. Hotel class. |
| `result.rating` | number \| null | When kind is hotel. |
| `result.reviewCount` | number \| null | When kind is hotel. |
| `result.distribution` | object[] | When kind is hotel. |
| `result.distribution[].stars` | number | When kind is hotel. |
| `result.distribution[].share` | number | When kind is hotel. |
| `result.aspects` | object[] | When kind is hotel. |
| `result.aspects[].title` | string | When kind is hotel. |
| `result.aspects[].positive` | number | When kind is hotel. |
| `result.aspects[].negative` | number | When kind is hotel. |
| `result.aspects[].total` | number | When kind is hotel. |
| `result.otherSites` | object[] | When kind is hotel. |
| `result.otherSites[].site` | string | When kind is hotel. |
| `result.otherSites[].rating` | number \| null | When kind is hotel. |
| `result.otherSites[].votes` | number \| null | When kind is hotel. |
| `result.keyword` | string \| null | When kind is categories_keyword or categories_profile. The keyword searched, for kind categories_keyword. |
| `result.total` | number | When kind is categories_keyword or categories_profile. Businesses compared. |
| `result.counts` | object[] | When kind is categories_keyword or categories_profile. |
| `result.counts[].category` | string | When kind is categories_keyword or categories_profile. |
| `result.counts[].primary` | number | When kind is categories_keyword or categories_profile. |
| `result.counts[].additional` | number | When kind is categories_keyword or categories_profile. |
| `result.counts[].total` | number | When kind is categories_keyword or categories_profile. |
| `result.profile` | object \| null | When kind is categories_keyword or categories_profile. |
| `result.profile.name` | string \| null | When kind is categories_keyword or categories_profile. |
| `result.profile.primaryCategory` | string \| null | When kind is categories_keyword or categories_profile. |
| `result.profile.additionalCategories` | string[] | When kind is categories_keyword or categories_profile. |
| `result.profile.cid` | string \| null | When kind is categories_keyword or categories_profile. |
| `result.missingCategories` | string[] | When kind is categories_keyword or categories_profile. Categories many of the businesses use and the profile does not. |
| `result.competitors` | object[] | When kind is categories_keyword or categories_profile. |
| `result.competitors[].rank` | number | When kind is categories_keyword or categories_profile. |
| `result.competitors[].name` | string | When kind is categories_keyword or categories_profile. |
| `result.competitors[].category` | string \| null | When kind is categories_keyword or categories_profile. |
| `result.competitors[].rating` | number \| null | When kind is categories_keyword or categories_profile. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/analyses/ID"
```

### `run_analysis`

Analyse any business from its Google Maps link. reviews reads up to limit reviews (2 credits per 100); posts reads its Google posts (5 credits); categories_profile compares its categories with the businesses around it and categories_keyword does it for a keyword (5 credits); hotel reads hotel reviews (3 credits). These are regular prices; a launch discount may lower them, and get_credits has the price in force. A result newer than 7 days is reused at no cost. Returns an id; read it with get_analysis.

- Scope: `run`
- REST: `POST /api/account/v1/analyses`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `kind` | reviews \| posts \| hotel \| categories_keyword \| categories_profile | yes |  |
| `maps_link` | string | yes | Google Maps link of the business, the long one with coordinates. |
| `keyword` | string | no | Required for categories_keyword. |
| `limit` | integer | no | Reviews to read for kind reviews, 100 to 1000. Default 1000. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Analysis id for get_analysis. |
| `status` | running \| ready \| failed |  |
| `creditsCharged` | number |  |
| `fromCache` | boolean | true when a result newer than 7 days was reused at no cost. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"kind":"reviews","maps_link":"https://www.google.com/maps/place/Example/@30.26,-97.74,17z"}' "https://openmapseo.com/api/account/v1/analyses"
```

### `run_pre_analysis`

Read any business and return a pre-sale score with each profile item rated weak, fair or good. Pass place: a Google Maps link (short maps.app.goo.gl links too), a Place ID or a CID. To start from a business name and city, call find_business first and pass the id of the match you pick. quick costs 2 credits and reads the listing; full costs 5 credits and adds posts, reviews and a comparison with the businesses around it. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Set include_pdf to get the PDF as base64.

- Scope: `run`
- REST: `POST /api/account/v1/pre-analyses`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `place` | string | no | Google Maps link, Place ID or CID of the business. |
| `place_id` | string | no | Google Place ID or CID of the business. Kept for older clients; use place. |
| `depth` | quick \| full | no |  Default "quick". |
| `hide_pending` | boolean \| true \| false | no | true to leave pending items out of the PDF. |
| `include_pdf` | boolean \| true \| false | no | true to return the PDF as base64 in pdfBase64. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `creditsCharged` | number |  |
| `preAnalysisId` | string \| null | Pass it to create_proposal as pre_analysis_id. null when the reading was not stored. |
| `name` | string |  |
| `category` | string |  |
| `address` | string |  |
| `rating` | string | Rating and review count as text. |
| `claimed` | string | Whether the profile is claimed, as text. |
| `score` | number | 0 to 100: the average of every item, weak 0, fair 50, good 100. |
| `checklist` | object[] |  |
| `checklist[].label` | string |  |
| `checklist[].ready` | boolean | true when level is good. |
| `checklist[].level` | weak \| fair \| good |  |
| `checklist[].detail` | string |  |
| `posts` | string \| null | One-line summary. null for depth quick. |
| `reviews` | string \| null | One-line summary. null for depth quick. |
| `competitors` | string \| null | One-line summary. null for depth quick. |
| `fileName` | string |  |
| `pdfBase64` | string | Optional. Only when include_pdf is true. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/pre-analyses"
```

### `find_business`

Find a business on Google Maps by name and city, to pick the one to pass to run_pre_analysis as place. Returns up to 5 matches. Costs 1 credit when it finds at least one match; an empty search is free. These are regular prices; a launch discount may lower them, and get_credits has the price in force.

- Scope: `run`
- REST: `POST /api/account/v1/businesses/find`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | string | yes | Business name, or part of it. |
| `city` | string | yes |  |
| `country` | string | yes | Two-letter ISO code of the country, such as BR, US or DE. Matches come only from this country. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `creditsCharged` | number |  |
| `matches` | object[] |  |
| `matches[].id` | string | Place ID, or CID when Google gives no Place ID. Pass it to run_pre_analysis as place. |
| `matches[].name` | string |  |
| `matches[].address` | string |  |
| `matches[].category` | string |  |
| `matches[].rating` | number \| null |  |
| `matches[].reviewCount` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"name":"Teeth whitening","city":"Austin","country":"US"}' "https://openmapseo.com/api/account/v1/businesses/find"
```

### `get_site_audit`

The latest audit of a profile's website: score from 0 to 100 and each check with what to fix.

- Scope: `read`
- REST: `GET /api/account/v1/site-audit`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `site` | string \| null | Website on the profile. |
| `audit` | object \| null | null when the website was never audited. |
| `audit.readAt` | string | ISO 8601 date and time, UTC. |
| `audit.previousScore` | number \| null |  |
| `audit.site` | string |  |
| `audit.score` | number | 0 to 100. |
| `audit.checks` | object[] |  |
| `audit.checks[].id` | nap \| schema \| map \| services \| speed \| https |  |
| `audit.checks[].state` | ok \| partial \| missing \| no_data |  |
| `audit.checks[].code` | string | What was found, for example nap_ok, schema_missing or map_link_only. |
| `audit.checks[].values` | map | Optional. Numbers behind the code, when there are any. |
| `audit.pages` | object[] | Pages with a problem. |
| `audit.pages[].url` | string |  |
| `audit.pages[].problems` | (broken \| noindex \| missing_title \| missing_description \| missing_h1 \| missing_viewport \| slow \| no_https)[] |  |
| `audit.speed` | object \| null | pagespeed is a lab score; load_time is how long the home page took to answer. |
| `audit.speed.source` | "pagespeed" | When source is pagespeed. |
| `audit.speed.score` | number | When source is pagespeed. |
| `audit.speed.lcpMs` | number \| null | When source is pagespeed. |
| `audit.speed.source` | "load_time" | When source is load_time. |
| `audit.speed.ms` | number | When source is load_time. |
| `audit.indexedPages` | number \| null | Pages with impressions in Search Console. null when Search Console is not connected. |
| `audit.toFix` | number | Checks and page problems left to fix. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/site-audit"
```

### `run_site_audit`

Audit a profile's website now: reads the home page and a few inner pages and checks them against the profile. Free. Once every two minutes.

- Scope: `write`
- REST: `POST /api/account/v1/site-audit`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `site` | string |  |
| `score` | number | 0 to 100. |
| `checks` | object[] |  |
| `checks[].id` | nap \| schema \| map \| services \| speed \| https |  |
| `checks[].state` | ok \| partial \| missing \| no_data |  |
| `checks[].code` | string | What was found, for example nap_ok, schema_missing or map_link_only. |
| `checks[].values` | map | Optional. Numbers behind the code, when there are any. |
| `pages` | object[] | Pages with a problem. |
| `pages[].url` | string |  |
| `pages[].problems` | (broken \| noindex \| missing_title \| missing_description \| missing_h1 \| missing_viewport \| slow \| no_https)[] |  |
| `speed` | object \| null | pagespeed is a lab score; load_time is how long the home page took to answer. |
| `speed.source` | "pagespeed" | When source is pagespeed. |
| `speed.score` | number | When source is pagespeed. |
| `speed.lcpMs` | number \| null | When source is pagespeed. |
| `speed.source` | "load_time" | When source is load_time. |
| `speed.ms` | number | When source is load_time. |
| `indexedPages` | number \| null | Pages with impressions in Search Console. null when Search Console is not connected. |
| `toFix` | number | Checks and page problems left to fix. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/site-audit"
```

### `run_site_crawl`

Crawl a profile's website now: follows its links on the same site, respects robots.txt, reads up to max_pages pages two at a time, and checks local SEO (name, address and phone against the profile, LocalBusiness schema, titles, descriptions, H1, location and service pages, broken links, canonical, hreflang, mixed content, image alt text, map, click to call, and home page speed). Free. 10 crawls per account a day, one at a time. It runs in the background: read it with get_site_crawl.

- Scope: `write`
- REST: `POST /api/account/v1/site-crawls`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `max_pages` | integer | no | Most pages to read, 5 to 200. Default 50. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `status` | "running" |  |
| `maxPages` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/site-crawls"
```

### `list_site_crawls`

The latest crawls of a profile's website, newest first, with status and score.

- Scope: `read`
- REST: `GET /api/account/v1/site-crawls`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `crawls` | object[] |  |
| `crawls[].id` | string |  |
| `crawls[].site` | string |  |
| `crawls[].status` | running \| done \| failed |  |
| `crawls[].error` | string \| null | Why it failed: unreachable, home_error, failed or interrupted. null otherwise. |
| `crawls[].maxPages` | number |  |
| `crawls[].pages` | number | Pages read. |
| `crawls[].score` | number \| null | 0 to 100. null until it is done. |
| `crawls[].issueCount` | number |  |
| `crawls[].startedAt` | string | ISO 8601 date and time, UTC. |
| `crawls[].finishedAt` | string \| null | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/site-crawls"
```

### `get_site_crawl`

One website crawl: score, every issue with the page it is on, each page's title, description and H1, and what changed since the crawl before.

- Scope: `read`
- REST: `GET /api/account/v1/site-crawls/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Crawl id from list_site_crawls or run_site_crawl. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `site` | string |  |
| `status` | running \| done \| failed |  |
| `error` | string \| null | Why it failed: unreachable, home_error, failed or interrupted. null otherwise. |
| `maxPages` | number |  |
| `pages` | number | Pages read. |
| `score` | number \| null | 0 to 100. null until it is done. |
| `issueCount` | number |  |
| `startedAt` | string | ISO 8601 date and time, UTC. |
| `finishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `issues` | object[] |  |
| `issues[].code` | broken_page \| missing_title \| duplicate_title \| long_title \| missing_description \| duplicate_description \| missing_h1 \| multiple_h1 \| noindex \| canonical_offsite \| canonical_elsewhere \| hreflang_invalid \| mixed_content \| images_without_alt \| schema_invalid \| schema_missing \| schema_incomplete \| schema_name_mismatch \| schema_phone_mismatch \| schema_address_mismatch \| schema_geo_far \| schema_hours_mismatch \| nap_name_missing \| nap_phone_missing \| nap_address_missing \| nap_phone_other \| no_click_to_call \| no_map \| service_page_missing \| city_page_missing \| slow_home |  |
| `issues[].name` | string | The issue in plain words. |
| `issues[].severity` | high \| medium \| low |  |
| `issues[].page` | string \| null | Page the issue is on. null for the whole site. |
| `issues[].detail` | string \| null |  |
| `pageList` | object[] |  |
| `pageList[].url` | string |  |
| `pageList[].status` | number |  |
| `pageList[].title` | string \| null |  |
| `pageList[].description` | string \| null |  |
| `pageList[].h1` | string \| null |  |
| `robotsBlocked` | number | Links skipped because robots.txt disallows them. |
| `leftInQueue` | number | Links found but not read because of max_pages. |
| `homeSpeed` | number \| null | PageSpeed score of the home page on mobile, 0 to 100, when Google answered. |
| `sincePrevious` | object \| null |  |
| `sincePrevious.previousId` | string |  |
| `sincePrevious.scoreChange` | number \| null |  |
| `sincePrevious.newIssues` | number |  |
| `sincePrevious.fixedIssues` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/site-crawls/ID"
```

### `export_site_crawl_csv`

The issues of one website crawl as CSV, the same file the app downloads: severity, issue, page and detail.

- Scope: `read`
- REST: `GET /api/account/v1/site-crawls/{id}/csv`
- CSV: REST answers the file itself as `text/csv`; MCP returns the CSV text as the tool text and `{ filename, csv }` in `structuredContent`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Crawl id from list_site_crawls or run_site_crawl. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `filename` | string |  |
| `csv` | string | The CSV text. REST answers it as text/csv; MCP returns it as the tool text. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/site-crawls/ID/csv"
```

### `get_citation_tracker`

The citation building tracker of a profile: the details to copy into each directory (name, address, phone, website, categories, hours, description), each directory with its add-listing link, status (todo, submitted, live, needs_fix), listing link, notes and last check, and the progress. Open Map SEO does not submit listings: the owner adds them in each directory and marks them here.

- Scope: `read`
- REST: `GET /api/account/v1/citation-tracker`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `details` | object |  |
| `details.name` | string |  |
| `details.address` | string \| null |  |
| `details.phone` | string \| null |  |
| `details.website` | string \| null |  |
| `details.description` | string \| null |  |
| `details.categories` | string[] |  |
| `details.hours` | string[] |  |
| `progress` | object |  |
| `progress.total` | number |  |
| `progress.live` | number |  |
| `progress.submitted` | number |  |
| `progress.needsFix` | number |  |
| `progress.todo` | number |  |
| `progress.percent` | number | Share of directories marked live. |
| `directories` | object[] |  |
| `directories[].directory` | string |  |
| `directories[].name` | string |  |
| `directories[].addListingUrl` | string | Where the business adds or claims its listing. |
| `directories[].custom` | boolean |  |
| `directories[].status` | todo \| submitted \| live \| needs_fix |  |
| `directories[].listingUrl` | string \| null |  |
| `directories[].notes` | string |  |
| `directories[].lastCheck` | object \| null | Last check of the listing page against the profile. null until checked. |
| `directories[].lastCheck.at` | string | ISO 8601 date and time, UTC. |
| `directories[].lastCheck.result` | consistent \| divergent \| incomplete \| not_found \| unreadable |  |
| `directories[].lastCheck.nameMatches` | boolean \| null |  |
| `directories[].lastCheck.phone` | match \| different \| missing \| null |  |
| `directories[].lastCheck.address` | match \| missing \| null |  |
| `directories[].foundByCitationCheck` | object \| null | What the last run_citations found in this directory. |
| `directories[].foundByCitationCheck.state` | consistent \| divergent \| incomplete |  |
| `directories[].foundByCitationCheck.url` | string |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/citation-tracker"
```

### `update_citation_listing`

Set the status, the listing link or the notes of one directory in the citation building tracker. Free. Only changes the tracker, never the directory.

- Scope: `write`
- REST: `POST /api/account/v1/citation-tracker/listing`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `directory` | string | yes | Directory id from get_citation_tracker, such as bing or custom:1a2b3c. |
| `status` | todo \| submitted \| live \| needs_fix | no |  |
| `listing_url` | string \| null | no | Link to the listing once it exists. null or an empty string clears it. |
| `notes` | string | no |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `directory` | string |  |
| `name` | string |  |
| `addListingUrl` | string | Where the business adds or claims its listing. |
| `custom` | boolean |  |
| `status` | todo \| submitted \| live \| needs_fix |  |
| `listingUrl` | string \| null |  |
| `notes` | string |  |
| `lastCheck` | object \| null | Last check of the listing page against the profile. null until checked. |
| `lastCheck.at` | string | ISO 8601 date and time, UTC. |
| `lastCheck.result` | consistent \| divergent \| incomplete \| not_found \| unreadable |  |
| `lastCheck.nameMatches` | boolean \| null |  |
| `lastCheck.phone` | match \| different \| missing \| null |  |
| `lastCheck.address` | match \| missing \| null |  |
| `foundByCitationCheck` | object \| null | What the last run_citations found in this directory. |
| `foundByCitationCheck.state` | consistent \| divergent \| incomplete |  |
| `foundByCitationCheck.url` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"directory":"example"}' "https://openmapseo.com/api/account/v1/citation-tracker/listing"
```

### `add_citation_directory`

Add a directory of your own to the citation building tracker, with the page where a business adds its listing. Adding the same name again returns the existing one.

- Scope: `write`
- REST: `POST /api/account/v1/citation-tracker/directories`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `name` | string | yes |  |
| `add_listing_url` | string | yes | http or https address. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `directory` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"name":"Teeth whitening","add_listing_url":"example"}' "https://openmapseo.com/api/account/v1/citation-tracker/directories"
```

### `remove_citation_directory`

Remove a directory you added to the citation building tracker, with its status and notes. The 22 built-in directories cannot be removed.

- Scope: `write`
- REST: `POST /api/account/v1/citation-tracker/directories/remove`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `directory` | string | yes | Directory id from get_citation_tracker, such as bing or custom:1a2b3c. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `removed` | boolean |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"directory":"example"}' "https://openmapseo.com/api/account/v1/citation-tracker/directories/remove"
```

### `check_citation_listing`

Open the saved listing link of one directory and compare its name, address and phone with the profile, the same comparison run_citations makes. Free. 30 checks per account an hour. Some directories block automated reads; the result is then unreadable.

- Scope: `write`
- REST: `POST /api/account/v1/citation-tracker/check`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `directory` | string | yes | Directory id from get_citation_tracker, such as bing or custom:1a2b3c. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `at` | string | ISO 8601 date and time, UTC. |
| `result` | consistent \| divergent \| incomplete \| not_found \| unreadable |  |
| `nameMatches` | boolean \| null |  |
| `phone` | match \| different \| missing \| null |  |
| `address` | match \| missing \| null |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"directory":"example"}' "https://openmapseo.com/api/account/v1/citation-tracker/check"
```

### `export_citation_tracker_csv`

The citation building tracker as CSV, the same file the app downloads: directory, status, listing link, add-listing link, last check, checked on and notes.

- Scope: `read`
- REST: `GET /api/account/v1/citation-tracker/csv`
- CSV: REST answers the file itself as `text/csv`; MCP returns the CSV text as the tool text and `{ filename, csv }` in `structuredContent`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `filename` | string |  |
| `csv` | string | The CSV text. REST answers it as text/csv; MCP returns it as the tool text. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/citation-tracker/csv"
```

### `get_data_feed`

The account's read-only data feed for Google Sheets and Looker Studio: whether a token is active, and the link of each table (CSV or JSON). The token itself is shown once, when an owner or manager creates it in the app under Connections, API and MCP. Feed links allow 120 requests an hour per token and 600 per IP address.

- Scope: `read`
- REST: `GET /api/account/v1/data-feed`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `active` | boolean |  |
| `prefix` | string \| null | First characters of the active token. |
| `createdAt` | string \| null | ISO 8601 date and time, UTC. |
| `lastUsedAt` | string \| null | ISO 8601 date and time, UTC. |
| `tables` | object[] |  |
| `tables[].table` | grids \| campaign-runs \| reviews-daily \| insights-daily \| health \| credits |  |
| `tables[].csv` | string | Link with TOKEN where the token goes. |
| `tables[].json` | string |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/data-feed"
```

### `revoke_data_feed_token`

Revoke the account's data feed token. Every Google Sheets or Looker Studio link that uses it stops working at once and answers 401. A new token is created in the app.

- Scope: `write`
- REST: `POST /api/account/v1/data-feed/revoke`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `revoked` | boolean | false when no token was active. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/data-feed/revoke"
```

### `get_data_feed_table`

One table of the data feed as rows, the same data the feed links return: grids (ARP, ATRP and SoLV per run and keyword), campaign-runs, reviews-daily, insights-daily, health or credits. Dates are UTC; about 400 days back.

- Scope: `read`
- REST: `GET /api/account/v1/data-feed/{table}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `table` | grids \| campaign-runs \| reviews-daily \| insights-daily \| health \| credits | yes |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `table` | grids \| campaign-runs \| reviews-daily \| insights-daily \| health \| credits |  |
| `columns` | string[] |  |
| `rows` | map[] |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/data-feed/TABLE"
```

### `list_reviews`

Reviews with the reply draft and its phase. By default the reviews of the Google business the connection follows; all_profiles=true (or profile_id) lists every connected profile in one list, newest first, with the profile of each review. Run sync_reviews first to bring new ones from Google; with all_profiles, needsSync=true means the list was never fetched.

- Scope: `read`
- REST: `GET /api/account/v1/reviews`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `all_profiles` | boolean \| true \| false | no | true for the reviews of every connected profile, the list that draft_review_replies_bulk and approve_review_replies_bulk work on. |
| `profile_id` | string | no | Only reviews of this profile, from list_profiles. Implies all_profiles. |
| `stars` | integer | no | Only reviews with this rating. |
| `min_stars` | integer | no | Only reviews with at least this rating. With all_profiles. |
| `phase` | no_draft \| awaiting_approval \| approved \| published \| publishing \| failed | no |  |
| `unanswered` | boolean \| true \| false | no | true for reviews without a reply on Google. |
| `replied` | boolean \| true \| false | no | true for reviews with a reply on Google, false for reviews without one. With all_profiles. |
| `since` | string | no | Only reviews written on or after this day, YYYY-MM-DD. With all_profiles. |
| `until` | string | no | Only reviews written on or before this day, YYYY-MM-DD. With all_profiles. |
| `changed` | boolean \| true \| false | no | true for reviews that are new or changed since they were last seen. |
| `limit` | integer | no |  Default 50. |
| `offset` | integer | no |  Default 0. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `total` | number | Reviews that match the filters, before limit and offset. |
| `reviews` | object[] |  |
| `reviews[].id` | string |  |
| `reviews[].author` | string |  |
| `reviews[].stars` | number | 1 to 5. |
| `reviews[].text` | string |  |
| `reviews[].createdAt` | string |  |
| `reviews[].replyOnGoogle` | string \| null | The reply that is live on Google, when there is one. |
| `reviews[].signal` | new \| changed \| seen |  |
| `reviews[].phase` | no_draft \| awaiting_approval \| approved \| published \| publishing \| failed | Where the reply draft is. |
| `reviews[].draft` | string \| null | The reply text. null in phase no_draft. |
| `reviews[].publishedAt` | string \| null |  |
| `reviews[].canPublish` | boolean | true when publish_review_reply can send the approved reply to Google. |
| `reviews[].profile` | object \| null | The profile the review belongs to. Set with all_profiles; null otherwise. |
| `reviews[].profile.id` | string \| null |  |
| `reviews[].profile.name` | string |  |
| `reviews[].error` | object \| null | Why the last publish failed, in phase failed. |
| `reviews[].error.code` | string |  |
| `reviews[].error.text` | string \| null | Google's own message, when Google sent one. |
| `reviews[].automaticReply` | object \| null | What automatic replies did with this review, if anything. |
| `reviews[].automaticReply.state` | working \| published \| held | held: left for a person. |
| `reviews[].automaticReply.text` | string \| null | The reply as it went to Google. |
| `reviews[].automaticReply.at` | string \| null | When it was published or held. |
| `reviews[].automaticReply.reason` | text_refused \| turned_off \| answered \| google_refused \| ai_unavailable \| person \| review_changed \| too_late \| low_rating \| null | Why it was held. text_refused: the AI text failed the checks. |
| `needsSync` | boolean | Optional. With all_profiles or profile_id. true when no review of these profiles was ever fetched from Google, so the empty list means not fetched yet, not no reviews: call sync_reviews with all_profiles=true (write scope), then list again. |
| `hint` | string | Optional. What to do next, when needsSync is true. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/reviews"
```

### `get_review`

One review with its reply draft and phase.

- Scope: `read`
- REST: `GET /api/account/v1/reviews/detail`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Review id from list_reviews. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `author` | string |  |
| `stars` | number | 1 to 5. |
| `text` | string |  |
| `createdAt` | string |  |
| `replyOnGoogle` | string \| null | The reply that is live on Google, when there is one. |
| `signal` | new \| changed \| seen |  |
| `phase` | no_draft \| awaiting_approval \| approved \| published \| publishing \| failed | Where the reply draft is. |
| `draft` | string \| null | The reply text. null in phase no_draft. |
| `publishedAt` | string \| null |  |
| `canPublish` | boolean | true when publish_review_reply can send the approved reply to Google. |
| `profile` | object \| null | The profile the review belongs to. Set with all_profiles; null otherwise. |
| `profile.id` | string \| null |  |
| `profile.name` | string |  |
| `error` | object \| null | Why the last publish failed, in phase failed. |
| `error.code` | string |  |
| `error.text` | string \| null | Google's own message, when Google sent one. |
| `automaticReply` | object \| null | What automatic replies did with this review, if anything. |
| `automaticReply.state` | working \| published \| held | held: left for a person. |
| `automaticReply.text` | string \| null | The reply as it went to Google. |
| `automaticReply.at` | string \| null | When it was published or held. |
| `automaticReply.reason` | text_refused \| turned_off \| answered \| google_refused \| ai_unavailable \| person \| review_changed \| too_late \| low_rating \| null | Why it was held. text_refused: the AI text failed the checks. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/reviews/detail?id=ID"
```

### `sync_reviews`

Fetch reviews from Google and store them. Free. Needs Google Business Profile connected. With all_profiles=true every connected profile is fetched, at most every 10 minutes per profile and at most 20 profiles per call, so Google's limits hold; call again for the rest.

- Scope: `write`
- REST: `POST /api/account/v1/reviews/sync`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. The call goes to the Google business the connection works on; a profile that is not that business answers 409 other_business, so the call never lands on another business. |
| `all_profiles` | boolean \| true \| false | no | true to fetch every connected profile into the all-profiles list. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `total` | number | Reviews stored after the sync, or fetched in this call with all_profiles. |
| `locations` | object[] | Optional. One entry per profile, with all_profiles. |
| `locations[].profileId` | string |  |
| `locations[].name` | string |  |
| `locations[].status` | synced \| waiting \| failed \| stopped | waiting: fetched less than 10 minutes ago, or past the limit of profiles per run; it is fetched on a later call. |
| `locations[].reviews` | number \| null |  |
| `locations[].error` | string \| null |  |
| `locations[].until` | string \| null | When this profile can be fetched again. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/reviews/sync"
```

### `get_review_auto_sync`

How often the server fetches the reviews of every connected profile on its own, when it last fetched them and about when it runs next. Free. New reviews land in the all-profiles list and send the new-review alerts.

- Scope: `read`
- REST: `GET /api/account/v1/reviews/auto-sync`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `frequency` | off \| every_6_hours \| daily | off, every_6_hours (the default) or daily. |
| `lastSyncedAt` | string \| null | When the reviews of the key's profiles were last fetched from Google, by hand or automatically. null before the first fetch. |
| `nextRunAt` | string \| null | About when the next automatic fetch runs. The server checks every hour. null when off. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/reviews/auto-sync"
```

### `set_review_auto_sync`

Set how often the server fetches the reviews of every connected profile on its own: off, every_6_hours (the default) or daily. Free. The person who created the key must still be able to change the account.

- Scope: `write`
- REST: `POST /api/account/v1/reviews/auto-sync`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `frequency` | off \| every_6_hours \| daily | yes | off, every_6_hours or daily. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `frequency` | off \| every_6_hours \| daily | off, every_6_hours (the default) or daily. |
| `lastSyncedAt` | string \| null | When the reviews of the key's profiles were last fetched from Google, by hand or automatically. null before the first fetch. |
| `nextRunAt` | string \| null | About when the next automatic fetch runs. The server checks every hour. null when off. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"frequency":"off"}' "https://openmapseo.com/api/account/v1/reviews/auto-sync"
```

### `draft_review_reply`

Write a reply draft for a review. Costs 1 credit when the server writes it with AI; a template reply is free when AI is not configured. These are regular prices; a launch discount may lower them, and get_credits has the price in force. A review that already has a draft returns it at no cost. The draft waits for approve_review_reply.

- Scope: `run`
- REST: `POST /api/account/v1/reviews/draft`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Review id from list_reviews. |
| `language` | en \| pt-BR \| es | no | Fallback language when the review has no text. Default "en". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `draft` | string |  |
| `creditsCharged` | number |  |
| `repeated` | boolean | true when the review already had a draft and nothing was charged. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"id":"ID"}' "https://openmapseo.com/api/account/v1/reviews/draft"
```

### `approve_review_reply`

Approve the reply draft of a review so it can be published. Free.

- Scope: `write`
- REST: `POST /api/account/v1/reviews/approve`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Review id from list_reviews. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `author` | string |  |
| `stars` | number | 1 to 5. |
| `text` | string |  |
| `createdAt` | string |  |
| `replyOnGoogle` | string \| null | The reply that is live on Google, when there is one. |
| `signal` | new \| changed \| seen |  |
| `phase` | no_draft \| awaiting_approval \| approved \| published \| publishing \| failed | Where the reply draft is. |
| `draft` | string \| null | The reply text. null in phase no_draft. |
| `publishedAt` | string \| null |  |
| `canPublish` | boolean | true when publish_review_reply can send the approved reply to Google. |
| `profile` | object \| null | The profile the review belongs to. Set with all_profiles; null otherwise. |
| `profile.id` | string \| null |  |
| `profile.name` | string |  |
| `error` | object \| null | Why the last publish failed, in phase failed. |
| `error.code` | string |  |
| `error.text` | string \| null | Google's own message, when Google sent one. |
| `automaticReply` | object \| null | What automatic replies did with this review, if anything. |
| `automaticReply.state` | working \| published \| held | held: left for a person. |
| `automaticReply.text` | string \| null | The reply as it went to Google. |
| `automaticReply.at` | string \| null | When it was published or held. |
| `automaticReply.reason` | text_refused \| turned_off \| answered \| google_refused \| ai_unavailable \| person \| review_changed \| too_late \| low_rating \| null | Why it was held. text_refused: the AI text failed the checks. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"id":"ID"}' "https://openmapseo.com/api/account/v1/reviews/approve"
```

### `reject_review_reply`

Discard the reply draft that waits for approval. The review goes back to no_draft. Free.

- Scope: `write`
- REST: `POST /api/account/v1/reviews/reject`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Review id from list_reviews. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `author` | string |  |
| `stars` | number | 1 to 5. |
| `text` | string |  |
| `createdAt` | string |  |
| `replyOnGoogle` | string \| null | The reply that is live on Google, when there is one. |
| `signal` | new \| changed \| seen |  |
| `phase` | no_draft \| awaiting_approval \| approved \| published \| publishing \| failed | Where the reply draft is. |
| `draft` | string \| null | The reply text. null in phase no_draft. |
| `publishedAt` | string \| null |  |
| `canPublish` | boolean | true when publish_review_reply can send the approved reply to Google. |
| `profile` | object \| null | The profile the review belongs to. Set with all_profiles; null otherwise. |
| `profile.id` | string \| null |  |
| `profile.name` | string |  |
| `error` | object \| null | Why the last publish failed, in phase failed. |
| `error.code` | string |  |
| `error.text` | string \| null | Google's own message, when Google sent one. |
| `automaticReply` | object \| null | What automatic replies did with this review, if anything. |
| `automaticReply.state` | working \| published \| held | held: left for a person. |
| `automaticReply.text` | string \| null | The reply as it went to Google. |
| `automaticReply.at` | string \| null | When it was published or held. |
| `automaticReply.reason` | text_refused \| turned_off \| answered \| google_refused \| ai_unavailable \| person \| review_changed \| too_late \| low_rating \| null | Why it was held. text_refused: the AI text failed the checks. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"id":"ID"}' "https://openmapseo.com/api/account/v1/reviews/reject"
```

### `publish_review_reply`

Publish the approved reply on Google. Send the approved text back in text: the call fails when it differs, so only the text that was approved goes out. A reply that is already published answers 409 wrong_phase, so a retry cannot publish twice. Needs Google Business connected.

- Scope: `run`
- REST: `POST /api/account/v1/reviews/publish`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Review id from list_reviews. |
| `text` | string | yes | The approved reply, exactly as get_review returns it in draft. |
| `profile_id` | string | no | Profile id from list_profiles. The call goes to the Google business the connection works on; a profile that is not that business answers 409 other_business, so the call never lands on another business. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `published` | true |  |
| `text` | string | The reply as it went to Google. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"id":"ID","text":"We now open on Saturdays from 9am to 1pm."}' "https://openmapseo.com/api/account/v1/reviews/publish"
```

### `draft_review_replies_bulk`

Write AI reply drafts for many reviews of the all-profiles list in one call. Send ids, or unreplied_min_stars to draft the newest reviews without a reply at or above that rating. Costs 1 credit per draft (reviewDraft in get_credits); each draft is charged on its own and a draft that fails is refunded. These are regular prices; a launch discount may lower them, and get_credits has the price in force. At most 50 per call. Drafts wait for approve_review_replies_bulk.

- Scope: `run`
- REST: `POST /api/account/v1/reviews/draft-bulk`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `ids` | string[] | no | Review ids from list_reviews with all_profiles. |
| `unreplied_min_stars` | integer | no | Instead of ids: the newest reviews without a reply and without a draft, at or above this rating. |
| `profile_id` | string | no | With unreplied_min_stars: only this profile. |
| `max_credits` | integer | no | Refuse the call with confirmation_failed when the drafts would cost more than this. |
| `language` | en \| pt-BR \| es | no | Fallback language when a review has no text. Default "en". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `requested` | number |  |
| `drafted` | number |  |
| `failed` | number |  |
| `skipped` | number |  |
| `creditsCharged` | number |  |
| `creditsRefunded` | number |  |
| `results` | object[] |  |
| `results[].id` | string |  |
| `results[].status` | drafted \| skipped \| failed |  |
| `results[].draft` | string \| null |  |
| `results[].creditsCharged` | number |  |
| `results[].code` | string \| null | Why it was skipped or failed: fase (already has a draft or a reply), saldo (not enough credits), ia (the AI failed; refunded), nao_encontrada, repetida. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/reviews/draft-bulk"
```

### `approve_review_replies_bulk`

Approve drafts of the all-profiles list and publish them on Google, each to its own profile. Send text to replace a draft before it goes out. A reply is published once: a review that is already published, publishing or replied on Google is skipped, so a repeated call cannot post twice. At most 20 replies go to Google per call; the rest stay approved as queued for the next call. Free. Changes what the public sees on Google.

- Scope: `run`
- REST: `POST /api/account/v1/reviews/approve-bulk`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `items` | object[] | yes |  |
| `confirm` | true | yes | Must be true. The replies go public on Google. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `published` | number |  |
| `failed` | number |  |
| `skipped` | number |  |
| `queued` | number |  |
| `results` | object[] |  |
| `results[].id` | string |  |
| `results[].status` | published \| failed \| skipped \| queued | queued: approved, waits for the next call because of the per-call limit or a Google limit. |
| `results[].text` | string \| null | The reply as it went to Google. |
| `results[].error` | object \| null |  |
| `results[].error.code` | string |  |
| `results[].error.message` | string \| null | Google's own message, when Google sent one. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"items":["example"],"confirm":true}' "https://openmapseo.com/api/account/v1/reviews/approve-bulk"
```

### `discard_review_replies_bulk`

Discard reply drafts of the all-profiles list that wait for approval, were approved but not sent yet, or failed, as Discard selected in the app. The reviews go back to no_draft and nothing is sent to Google. Replies already published are left alone. At most 50 per call. Free.

- Scope: `write`
- REST: `POST /api/account/v1/reviews/discard-bulk`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `ids` | string[] | yes | Review ids from list_reviews with all_profiles. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `discarded` | number | Drafts discarded. Ids that had no draft to discard are not counted. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"ids":["example"]}' "https://openmapseo.com/api/account/v1/reviews/discard-bulk"
```

### `get_review_auto_reply`

Whether new Google reviews of each profile get an automatic reply, why it is paused when it is, the price in force per reply and how soon a reply goes out. Free. The replies themselves are in list_reviews, in automaticReply.

- Scope: `read`
- REST: `GET /api/account/v1/reviews/auto-reply`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Only this profile, from list_profiles. Omit for every connected profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `creditsPerReply` | number | The price in force. |
| `maxRepliesPerRun` | number | Most replies per profile in one hourly run. |
| `fetchFrequency` | off \| every_6_hours \| daily | From set_review_auto_sync. off: a review is answered only after sync_reviews with all_profiles fetches it. |
| `repliesWithinHours` | number \| null | About the longest wait for a reply. null when fetchFrequency is off. |
| `profiles` | object[] |  |
| `profiles[].profileId` | string |  |
| `profiles[].name` | string |  |
| `profiles[].status` | off \| on \| paused | paused: on, but nothing is sent until the reason is fixed. |
| `profiles[].reason` | price_changed \| google_access \| ai_unavailable \| no_credits \| null | Why it is paused. price_changed: turn it on again to accept the new price. google_access: connect Google Business again. ai_unavailable: retried every hour. |
| `profiles[].since` | string \| null | Reviews written from this moment on are answered. null when off. |
| `profiles[].acceptedCredits` | number \| null | Price per reply accepted at turn-on. A higher one pauses it. null when off. |
| `profiles[].waiting` | number | New reviews that wait for their reply. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/reviews/auto-reply"
```

### `set_review_auto_reply`

Turn automatic review replies on or off for one profile. When on, AI answers each new Google review of 3 stars or more and publishes with no approval. Price: 1 credit per reply (reviewDraft in get_credits), at most 10 replies per hour. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Tell the person this before you send confirm true. Reviews from before turn-on or over 7 days old, with fewer stars, or with a reply or draft, are left alone. off stops every reply not sent yet. Changes what the public sees on Google.

- Scope: `run`
- REST: `POST /api/account/v1/reviews/auto-reply`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | yes | Profile id from list_profiles. |
| `status` | on \| off | yes |  |
| `confirm` | boolean \| true \| false | no | Must be true to turn it on. Without it the call answers confirm_required with the price in force. |
| `max_credits` | integer | no | Refuse with confirmation_failed when one reply is more than this. |
| `language` | en \| pt-BR \| es | no | Fallback language when a review has no text. Default "en". |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `creditsPerReply` | number | The price in force. |
| `maxRepliesPerRun` | number | Most replies per profile in one hourly run. |
| `fetchFrequency` | off \| every_6_hours \| daily | From set_review_auto_sync. off: a review is answered only after sync_reviews with all_profiles fetches it. |
| `repliesWithinHours` | number \| null | About the longest wait for a reply. null when fetchFrequency is off. |
| `profiles` | object[] |  |
| `profiles[].profileId` | string |  |
| `profiles[].name` | string |  |
| `profiles[].status` | off \| on \| paused | paused: on, but nothing is sent until the reason is fixed. |
| `profiles[].reason` | price_changed \| google_access \| ai_unavailable \| no_credits \| null | Why it is paused. price_changed: turn it on again to accept the new price. google_access: connect Google Business again. ai_unavailable: retried every hour. |
| `profiles[].since` | string \| null | Reviews written from this moment on are answered. null when off. |
| `profiles[].acceptedCredits` | number \| null | Price per reply accepted at turn-on. A higher one pauses it. null when off. |
| `profiles[].waiting` | number | New reviews that wait for their reply. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"profile_id":"example","status":"on"}' "https://openmapseo.com/api/account/v1/reviews/auto-reply"
```

### `get_review_themes`

The latest review themes of a profile and of the competitors it was compared with: for each theme, how many reviews mention it and the positive and negative share. Analyses still reading move forward on this call. Also returns what run_review_themes would cost now. Free.

- Scope: `read`
- REST: `GET /api/account/v1/review-themes`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `own` | object \| null |  |
| `own.id` | string |  |
| `own.subject` | own \| competitor |  |
| `own.placeId` | string \| null | Google Place ID of the competitor. null for the profile itself. |
| `own.name` | string |  |
| `own.status` | running \| reading \| ready \| failed | reading waits for the competitor's reviews; call get_review_themes again in a minute. |
| `own.reviewCount` | number | Reviews with text that were analysed. |
| `own.themes` | object[] |  |
| `own.themes[].theme` | service \| staff \| price \| wait_time \| cleanliness \| quality \| atmosphere \| location |  |
| `own.themes[].mentions` | number | Reviews that talk about the theme. |
| `own.themes[].positive` | number |  |
| `own.themes[].negative` | number |  |
| `own.themes[].positiveShare` | number | Percent of the mentions that are positive. |
| `own.themes[].negativeShare` | number | Percent of the mentions that are negative. |
| `own.themes[].reach` | number | Percent of the analysed reviews that mention the theme. |
| `own.credits` | number | Credits this analysis cost. 0 after a refund. |
| `own.error` | string \| null |  |
| `own.createdAt` | string | ISO 8601 date and time, UTC. |
| `competitors` | object[] |  |
| `competitors[].id` | string |  |
| `competitors[].subject` | own \| competitor |  |
| `competitors[].placeId` | string \| null | Google Place ID of the competitor. null for the profile itself. |
| `competitors[].name` | string |  |
| `competitors[].status` | running \| reading \| ready \| failed | reading waits for the competitor's reviews; call get_review_themes again in a minute. |
| `competitors[].reviewCount` | number | Reviews with text that were analysed. |
| `competitors[].themes` | object[] |  |
| `competitors[].themes[].theme` | service \| staff \| price \| wait_time \| cleanliness \| quality \| atmosphere \| location |  |
| `competitors[].themes[].mentions` | number | Reviews that talk about the theme. |
| `competitors[].themes[].positive` | number |  |
| `competitors[].themes[].negative` | number |  |
| `competitors[].themes[].positiveShare` | number | Percent of the mentions that are positive. |
| `competitors[].themes[].negativeShare` | number | Percent of the mentions that are negative. |
| `competitors[].themes[].reach` | number | Percent of the analysed reviews that mention the theme. |
| `competitors[].credits` | number | Credits this analysis cost. 0 after a refund. |
| `competitors[].error` | string \| null |  |
| `competitors[].createdAt` | string | ISO 8601 date and time, UTC. |
| `nextRun` | object |  |
| `nextRun.reviews` | number | Stored reviews with text that a new run would analyse. |
| `nextRun.credits` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/review-themes"
```

### `run_review_themes`

Group a profile's stored reviews into themes (service, staff, price, wait_time, cleanliness, quality, atmosphere, location) with the AI model, each marked positive or negative. Reads up to 150 of the newest reviews with text. Costs 1 credit for every 15 reviews, rounded up (reviewDraft in get_credits); get_review_themes has nextRun.credits. These are regular prices; a launch discount may lower them, and get_credits has the price in force. A failed analysis is refunded.

- Scope: `run`
- REST: `POST /api/account/v1/review-themes`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `max_credits` | integer | no | Refuse with confirmation_failed when the analysis would cost more than this. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `analysis` | object |  |
| `analysis.id` | string |  |
| `analysis.subject` | own \| competitor |  |
| `analysis.placeId` | string \| null | Google Place ID of the competitor. null for the profile itself. |
| `analysis.name` | string |  |
| `analysis.status` | running \| reading \| ready \| failed | reading waits for the competitor's reviews; call get_review_themes again in a minute. |
| `analysis.reviewCount` | number | Reviews with text that were analysed. |
| `analysis.themes` | object[] |  |
| `analysis.themes[].theme` | service \| staff \| price \| wait_time \| cleanliness \| quality \| atmosphere \| location |  |
| `analysis.themes[].mentions` | number | Reviews that talk about the theme. |
| `analysis.themes[].positive` | number |  |
| `analysis.themes[].negative` | number |  |
| `analysis.themes[].positiveShare` | number | Percent of the mentions that are positive. |
| `analysis.themes[].negativeShare` | number | Percent of the mentions that are negative. |
| `analysis.themes[].reach` | number | Percent of the analysed reviews that mention the theme. |
| `analysis.credits` | number | Credits this analysis cost. 0 after a refund. |
| `analysis.error` | string \| null |  |
| `analysis.createdAt` | string | ISO 8601 date and time, UTC. |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/review-themes"
```

### `run_competitor_review_themes`

Compare review themes with up to 3 competitors from the latest get_competitors read: reads each competitor's 100 newest reviews and analyses up to 60 with text. Costs 6 credits per competitor (competitorReviewThemes in get_credits). These are regular prices; a launch discount may lower them, and get_credits has the price in force. A read or analysis that fails is refunded. Reading takes a few minutes; poll get_review_themes.

- Scope: `run`
- REST: `POST /api/account/v1/review-themes/competitors`
- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `place_ids` | string[] | yes | Competitor placeId values from get_competitors. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `analyses` | object[] |  |
| `analyses[].id` | string |  |
| `analyses[].subject` | own \| competitor |  |
| `analyses[].placeId` | string \| null | Google Place ID of the competitor. null for the profile itself. |
| `analyses[].name` | string |  |
| `analyses[].status` | running \| reading \| ready \| failed | reading waits for the competitor's reviews; call get_review_themes again in a minute. |
| `analyses[].reviewCount` | number | Reviews with text that were analysed. |
| `analyses[].themes` | object[] |  |
| `analyses[].themes[].theme` | service \| staff \| price \| wait_time \| cleanliness \| quality \| atmosphere \| location |  |
| `analyses[].themes[].mentions` | number | Reviews that talk about the theme. |
| `analyses[].themes[].positive` | number |  |
| `analyses[].themes[].negative` | number |  |
| `analyses[].themes[].positiveShare` | number | Percent of the mentions that are positive. |
| `analyses[].themes[].negativeShare` | number | Percent of the mentions that are negative. |
| `analyses[].themes[].reach` | number | Percent of the analysed reviews that mention the theme. |
| `analyses[].credits` | number | Credits this analysis cost. 0 after a refund. |
| `analyses[].error` | string \| null |  |
| `analyses[].createdAt` | string | ISO 8601 date and time, UTC. |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"place_ids":["example"]}' "https://openmapseo.com/api/account/v1/review-themes/competitors"
```

### `list_posts`

The post calendar of the account: drafts, approved, scheduled, published, failed and paused posts with the day of each one and its schedule. schedule_post sends an approved post to Google at a set time; publish_google_post with post_id sends one now.

- Scope: `read`
- REST: `GET /api/account/v1/posts`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `month` | string | no | Only posts of this month, YYYY-MM. |
| `status` | draft \| approved \| scheduled \| published \| failed \| paused | no | Only posts with this status. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `posts` | object[] |  |
| `posts[].id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `posts[].kind` | update \| offer \| event |  |
| `posts[].title` | string |  |
| `posts[].text` | string |  |
| `posts[].day` | string | Calendar day, YYYY-MM-DD. |
| `posts[].cta` | object |  |
| `posts[].cta.kind` | none \| call \| learn_more \| book \| order |  |
| `posts[].cta.url` | string \| null |  |
| `posts[].imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `posts[].phase` | draft \| approved |  |
| `posts[].approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `posts[].published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `posts[].publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `posts[].googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `posts[].status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `posts[].schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `posts[].schedule.publishAt` | string | When the post goes to Google, UTC. |
| `posts[].schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `posts[].schedule.time` | string | Local time, HH:MM, in timeZone. |
| `posts[].schedule.timeZone` | string | IANA time zone of day and time. |
| `posts[].schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `posts[].schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `posts[].schedule.error` | object \| null |  |
| `posts[].schedule.error.code` | string |  |
| `posts[].schedule.error.text` | string \| null | Google's own message, when Google sent one. |
| `timeZone` | string \| null | Time zone the calendar schedules in. null until a post is scheduled. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/posts"
```

### `get_post`

One post of the calendar with its status, its schedule and whether it was published on Google.

- Scope: `read`
- REST: `GET /api/account/v1/posts/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Post id from list_posts. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `kind` | update \| offer \| event |  |
| `title` | string |  |
| `text` | string |  |
| `day` | string | Calendar day, YYYY-MM-DD. |
| `cta` | object |  |
| `cta.kind` | none \| call \| learn_more \| book \| order |  |
| `cta.url` | string \| null |  |
| `imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `phase` | draft \| approved |  |
| `approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `schedule.publishAt` | string | When the post goes to Google, UTC. |
| `schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `schedule.time` | string | Local time, HH:MM, in timeZone. |
| `schedule.timeZone` | string | IANA time zone of day and time. |
| `schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `schedule.error` | object \| null |  |
| `schedule.error.code` | string |  |
| `schedule.error.text` | string \| null | Google's own message, when Google sent one. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/posts/ID"
```

### `create_post_draft`

Add a post draft to the calendar on a given day. Free. Nothing is sent to Google.

- Scope: `write`
- REST: `POST /api/account/v1/posts`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `kind` | update \| offer \| event | no |  Default "update". |
| `title` | string | yes |  |
| `text` | string | yes |  |
| `day` | string | yes | Calendar day, YYYY-MM-DD. |
| `cta_kind` | none \| call \| learn_more \| book \| order | no | Button under the post. Default "none". |
| `cta_url` | string | no | https address for learn_more, book and order. |
| `image_url` | string | no | https address of a photo for the post: one from list_profile_photos, or the url that upload_post_photo returns. Google fetches it when the post is published. |
| `id` | string | no | Your own id for the post. Omit to get one. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `kind` | update \| offer \| event |  |
| `title` | string |  |
| `text` | string |  |
| `day` | string | Calendar day, YYYY-MM-DD. |
| `cta` | object |  |
| `cta.kind` | none \| call \| learn_more \| book \| order |  |
| `cta.url` | string \| null |  |
| `imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `phase` | draft \| approved |  |
| `approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `schedule.publishAt` | string | When the post goes to Google, UTC. |
| `schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `schedule.time` | string | Local time, HH:MM, in timeZone. |
| `schedule.timeZone` | string | IANA time zone of day and time. |
| `schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `schedule.error` | object \| null |  |
| `schedule.error.code` | string |  |
| `schedule.error.text` | string \| null | Google's own message, when Google sent one. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"title":"New opening hours","text":"We now open on Saturdays from 9am to 1pm.","day":"2027-01-15"}' "https://openmapseo.com/api/account/v1/posts"
```

### `write_post_draft`

Write a post draft with AI from a short topic and the business profile (name, category, city, services, website), and add it to the calendar as a draft. Costs 1 credit (reviewDraft in get_credits). with_image also generates an image for the draft, 19 credits more (postImage in get_credits), charged only when the image is made. These are regular prices; a launch discount may lower them, and get_credits has the price in force. A refused or failed draft is not charged. Nothing is sent to Google.

- Scope: `run`
- REST: `POST /api/account/v1/posts/write`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `topic` | string | yes | What the post is about: a short topic or offer. |
| `kind` | update \| offer \| event | no |  Default "update". |
| `language` | en \| pt-BR \| es | no | Language the AI writes in. Default "en". |
| `tone` | plain \| friendly \| professional | no | Tone of the text. Default "friendly". |
| `day` | string | no | Calendar day for the draft, YYYY-MM-DD. Omit for tomorrow. |
| `with_image` | boolean \| true \| false | no | true to also generate an AI image for the draft, in the draft's language. Needs a Gemini key on the server. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `post` | object |  |
| `post.id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `post.kind` | update \| offer \| event |  |
| `post.title` | string |  |
| `post.text` | string |  |
| `post.day` | string | Calendar day, YYYY-MM-DD. |
| `post.cta` | object |  |
| `post.cta.kind` | none \| call \| learn_more \| book \| order |  |
| `post.cta.url` | string \| null |  |
| `post.imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `post.phase` | draft \| approved |  |
| `post.approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `post.published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `post.publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `post.googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `post.status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `post.schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `post.schedule.publishAt` | string | When the post goes to Google, UTC. |
| `post.schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `post.schedule.time` | string | Local time, HH:MM, in timeZone. |
| `post.schedule.timeZone` | string | IANA time zone of day and time. |
| `post.schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `post.schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `post.schedule.error` | object \| null |  |
| `post.schedule.error.code` | string |  |
| `post.schedule.error.text` | string \| null | Google's own message, when Google sent one. |
| `creditsCharged` | number | Credits for the draft plus the image, when one was made. |
| `imageError` | string \| null | Why with_image made no image, as an error code such as image_blocked; the draft is kept and the image is not charged. null when no image was asked or it was made. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"topic":"example"}' "https://openmapseo.com/api/account/v1/posts/write"
```

### `fill_post_month`

Write 1 to 8 post drafts with AI for the next weeks, on the weekdays you pick, and add them to the calendar as drafts. Days that already have a post are skipped. Costs 1 credit per draft (reviewDraft in get_credits); drafts the AI could not write are not charged. with_image also generates an image for each draft, 19 credits more per image (postImage in get_credits); images that fail are not charged. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Nothing is sent to Google.

- Scope: `run`
- REST: `POST /api/account/v1/posts/fill-month`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `count` | integer | yes | Number of drafts. |
| `weekdays` | sunday \| monday \| tuesday \| wednesday \| thursday \| friday \| saturday[] | yes | Weekdays to post on. |
| `notes` | string | no | Topics, offers or dates the AI should mention. |
| `kind` | update \| offer \| event | no |  Default "update". |
| `language` | en \| pt-BR \| es | no | Language the AI writes in. Default "en". |
| `tone` | plain \| friendly \| professional | no | Tone of the text. Default "friendly". |
| `start_day` | string | no | First day that can get a draft, YYYY-MM-DD. Omit for tomorrow. |
| `with_image` | boolean \| true \| false | no | true to also generate an AI image for each draft. Needs a Gemini key on the server; the whole price of drafts and images must be in the balance. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `posts` | object[] |  |
| `posts[].id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `posts[].kind` | update \| offer \| event |  |
| `posts[].title` | string |  |
| `posts[].text` | string |  |
| `posts[].day` | string | Calendar day, YYYY-MM-DD. |
| `posts[].cta` | object |  |
| `posts[].cta.kind` | none \| call \| learn_more \| book \| order |  |
| `posts[].cta.url` | string \| null |  |
| `posts[].imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `posts[].phase` | draft \| approved |  |
| `posts[].approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `posts[].published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `posts[].publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `posts[].googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `posts[].status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `posts[].schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `posts[].schedule.publishAt` | string | When the post goes to Google, UTC. |
| `posts[].schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `posts[].schedule.time` | string | Local time, HH:MM, in timeZone. |
| `posts[].schedule.timeZone` | string | IANA time zone of day and time. |
| `posts[].schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `posts[].schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `posts[].schedule.error` | object \| null |  |
| `posts[].schedule.error.code` | string |  |
| `posts[].schedule.error.text` | string \| null | Google's own message, when Google sent one. |
| `creditsCharged` | number |  |
| `failed` | number | Drafts the AI could not write. They were not charged. |
| `imagesFailed` | number | Drafts left without an image because the image failed. Those images were not charged. 0 without with_image. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"count":1,"weekdays":["sunday"]}' "https://openmapseo.com/api/account/v1/posts/fill-month"
```

### `generate_post_image`

Generate a photo-realistic image for a post with AI and store it like an uploaded photo. Send prompt, or post_id or text to build the prompt from the post and the business in language; with post_id the image is attached to that draft unless attach is false. Prompts asking for real people, other brands or logos, or text are refused before any charge. Costs 19 credits per image (postImage in get_credits); a blocked or failed image is not charged. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Needs a Gemini key on the server.

- Scope: `run`
- REST: `POST /api/account/v1/posts/images`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `prompt` | string | no | What the image shows. Leave it out to build it from post_id or text. |
| `post_id` | string | no | Calendar post to draw from and attach the image to. |
| `text` | string | no | Post text to draw from when there is no post_id. |
| `language` | en \| pt-BR \| es | no | Language of the prompt the app writes from post_id or text. Default "en". |
| `style` | auto \| work \| place \| product \| offer \| photo | no | Kind of picture: work (the service being done), place, product, offer, or photo to improve the first photo in reference_urls. Default "auto". |
| `reference_urls` | string[] | no | Photos to follow: addresses from upload_post_photo, list_profile_photos or the referencePhotos of get_profile_brand. Omit to use the saved reference photos of the business. |
| `use_logo` | boolean \| true \| false | no | true to place the saved logo of the business in the lower right corner. |
| `attach` | boolean \| true \| false | no | false to only return the image without attaching it to post_id. Default true. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `imageId` | string | Id of the stored image. |
| `url` | string | Public https address of the image. Pass it as image_url to update_post_draft or create_post_draft. |
| `prompt` | string | The prompt the image was made from. |
| `creditsCharged` | number |  |
| `post` | object \| null | The post with its new image, when post_id was sent and attach was not false. null otherwise. |
| `post.id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `post.kind` | update \| offer \| event |  |
| `post.title` | string |  |
| `post.text` | string |  |
| `post.day` | string | Calendar day, YYYY-MM-DD. |
| `post.cta` | object |  |
| `post.cta.kind` | none \| call \| learn_more \| book \| order |  |
| `post.cta.url` | string \| null |  |
| `post.imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `post.phase` | draft \| approved |  |
| `post.approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `post.published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `post.publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `post.googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `post.status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `post.schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `post.schedule.publishAt` | string | When the post goes to Google, UTC. |
| `post.schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `post.schedule.time` | string | Local time, HH:MM, in timeZone. |
| `post.schedule.timeZone` | string | IANA time zone of day and time. |
| `post.schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `post.schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `post.schedule.error` | object \| null |  |
| `post.schedule.error.code` | string |  |
| `post.schedule.error.text` | string \| null | Google's own message, when Google sent one. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/posts/images"
```

### `update_post_draft`

Change a post draft: kind, title, text, day, button or photo. Only the fields sent change; image_url null removes the photo. Free. An approved post answers 409 wrong_phase: call reopen_post first.

- Scope: `write`
- REST: `POST /api/account/v1/posts/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Post id from list_posts. |
| `kind` | update \| offer \| event | no |  |
| `title` | string | no |  |
| `text` | string | no |  |
| `day` | string | no | Calendar day, YYYY-MM-DD. |
| `cta_kind` | none \| call \| learn_more \| book \| order | no | Button under the post. |
| `cta_url` | string | no | https address for learn_more, book and order. Send cta_kind with it. |
| `image_url` | string \| null | no |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `kind` | update \| offer \| event |  |
| `title` | string |  |
| `text` | string |  |
| `day` | string | Calendar day, YYYY-MM-DD. |
| `cta` | object |  |
| `cta.kind` | none \| call \| learn_more \| book \| order |  |
| `cta.url` | string \| null |  |
| `imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `phase` | draft \| approved |  |
| `approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `schedule.publishAt` | string | When the post goes to Google, UTC. |
| `schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `schedule.time` | string | Local time, HH:MM, in timeZone. |
| `schedule.timeZone` | string | IANA time zone of day and time. |
| `schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `schedule.error` | object \| null |  |
| `schedule.error.code` | string |  |
| `schedule.error.text` | string \| null | Google's own message, when Google sent one. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/posts/ID"
```

### `schedule_post`

Schedule a calendar post to go to the connected Google Business Profile at a local day and time. A draft is approved by this call. To move a post that is already scheduled and still waiting, call it again with the new day and time. Send profile_ids to publish it to several connected profiles: the post goes to the first one and a copy is scheduled for each other one, one scheduled post per profile. The scheduler publishes each once, retries up to 3 times when Google does not answer, then marks it failed and sends an alert. Publishing is free. It goes out only while Google stays connected.

- Scope: `run`
- REST: `POST /api/account/v1/posts/{id}/schedule`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Post id from list_posts. |
| `time` | string | yes | Local time, HH:MM, 24 hours. |
| `day` | string | no | Calendar day, YYYY-MM-DD. Omit to keep the post's day. A draft, or a post whose schedule is still waiting, can change day; any other approved post needs reopen_post first. |
| `time_zone` | string | no | IANA time zone of day and time, for example America/Sao_Paulo. Omit to use the calendar's time zone (list_posts timeZone), or America/Sao_Paulo when the calendar has none. |
| `profile_ids` | string[] | no | Connected profiles from list_profiles to publish to, up to 20. Omit for the profile the post already has, or the only connected profile of the account. A post whose business is gone, off or unlinked is paused and not sent; send this to pick one. |
| `language` | en \| pt-BR \| es | no | Language for text sent to or read from Google. Default "en". |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `kind` | update \| offer \| event |  |
| `title` | string |  |
| `text` | string |  |
| `day` | string | Calendar day, YYYY-MM-DD. |
| `cta` | object |  |
| `cta.kind` | none \| call \| learn_more \| book \| order |  |
| `cta.url` | string \| null |  |
| `imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `phase` | draft \| approved |  |
| `approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `schedule.publishAt` | string | When the post goes to Google, UTC. |
| `schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `schedule.time` | string | Local time, HH:MM, in timeZone. |
| `schedule.timeZone` | string | IANA time zone of day and time. |
| `schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `schedule.error` | object \| null |  |
| `schedule.error.code` | string |  |
| `schedule.error.text` | string \| null | Google's own message, when Google sent one. |
| `copies` | object[] | One entry per profile in profile_ids, the first is this post. Empty without profile_ids. |
| `copies[].profileId` | string |  |
| `copies[].postId` | string |  |
| `copies[].scheduled` | boolean |  |
| `copies[].error` | string \| null |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"time":"example"}' "https://openmapseo.com/api/account/v1/posts/ID/schedule"
```

### `cancel_scheduled_post`

Stop the automatic publication of a scheduled, failed or paused post. The post stays approved in the calendar. Free. A post that is already on Google stays there.

- Scope: `write`
- REST: `POST /api/account/v1/posts/{id}/cancel-schedule`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Post id from list_posts. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `kind` | update \| offer \| event |  |
| `title` | string |  |
| `text` | string |  |
| `day` | string | Calendar day, YYYY-MM-DD. |
| `cta` | object |  |
| `cta.kind` | none \| call \| learn_more \| book \| order |  |
| `cta.url` | string \| null |  |
| `imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `phase` | draft \| approved |  |
| `approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `schedule.publishAt` | string | When the post goes to Google, UTC. |
| `schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `schedule.time` | string | Local time, HH:MM, in timeZone. |
| `schedule.timeZone` | string | IANA time zone of day and time. |
| `schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `schedule.error` | object \| null |  |
| `schedule.error.code` | string |  |
| `schedule.error.text` | string \| null | Google's own message, when Google sent one. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/posts/ID/cancel-schedule"
```

### `approve_post`

Approve a post draft of the calendar. Free. Approving an approved post changes nothing.

- Scope: `write`
- REST: `POST /api/account/v1/posts/{id}/approve`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Post id from list_posts. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `kind` | update \| offer \| event |  |
| `title` | string |  |
| `text` | string |  |
| `day` | string | Calendar day, YYYY-MM-DD. |
| `cta` | object |  |
| `cta.kind` | none \| call \| learn_more \| book \| order |  |
| `cta.url` | string \| null |  |
| `imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `phase` | draft \| approved |  |
| `approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `schedule.publishAt` | string | When the post goes to Google, UTC. |
| `schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `schedule.time` | string | Local time, HH:MM, in timeZone. |
| `schedule.timeZone` | string | IANA time zone of day and time. |
| `schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `schedule.error` | object \| null |  |
| `schedule.error.code` | string |  |
| `schedule.error.text` | string \| null | Google's own message, when Google sent one. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/posts/ID/approve"
```

### `reopen_post`

Take an approved post back to draft so it can be changed or moved. This also stops its schedule. Free. Reopening a draft changes nothing. A post that is already on Google stays there.

- Scope: `write`
- REST: `POST /api/account/v1/posts/{id}/reopen`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Post id from list_posts. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Pass it to publish_google_post as post_id once the post is approved. |
| `kind` | update \| offer \| event |  |
| `title` | string |  |
| `text` | string |  |
| `day` | string | Calendar day, YYYY-MM-DD. |
| `cta` | object |  |
| `cta.kind` | none \| call \| learn_more \| book \| order |  |
| `cta.url` | string \| null |  |
| `imageUrl` | string \| null | https address of the photo sent with the post. null when the post has no photo. |
| `phase` | draft \| approved |  |
| `approvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `published` | boolean | true when this post was sent to Google, by publish_google_post or by its schedule. |
| `publishedAt` | string \| null | ISO 8601 date and time, UTC. |
| `googlePostName` | string \| null | Name of the post on Google, as list_google_posts returns it. |
| `status` | draft \| approved \| scheduled \| published \| failed \| paused | draft, approved (not scheduled), scheduled (waits for its time), published, failed or paused; see schedule.error. |
| `schedule` | object \| null | The automatic publication of this post. null when it is not scheduled. |
| `schedule.publishAt` | string | When the post goes to Google, UTC. |
| `schedule.day` | string | Calendar day, YYYY-MM-DD. |
| `schedule.time` | string | Local time, HH:MM, in timeZone. |
| `schedule.timeZone` | string | IANA time zone of day and time. |
| `schedule.attempts` | number | Publish attempts so far. The scheduler tries up to 3 times when Google does not answer. |
| `schedule.nextAttemptAt` | string \| null | Next try, UTC, while the status is scheduled. |
| `schedule.error` | object \| null |  |
| `schedule.error.code` | string |  |
| `schedule.error.text` | string \| null | Google's own message, when Google sent one. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/posts/ID/reopen"
```

### `delete_post`

Remove a post from the calendar, draft or approved, and stop its schedule. Free. A post that is already on Google stays there.

- Scope: `write`
- REST: `POST /api/account/v1/posts/{id}/delete`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Post id from list_posts. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `deleted` | true |  |
| `remaining` | number | Posts left in the calendar. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/posts/ID/delete"
```

### `list_google_posts`

The posts that are live on the connected Google Business listing, read from Google. Needs Google Business connected.

- Scope: `read`
- REST: `GET /api/account/v1/google-posts`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `language` | en \| pt-BR \| es | no | Language for text sent to or read from Google. Default "en". |
| `profile_id` | string | no | Profile id from list_profiles. The call goes to the Google business the connection works on; a profile that is not that business answers 409 other_business, so the call never lands on another business. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connection` | not_connected \| dropped \| connected |  |
| `location` | string \| null | Name of the connected Google business. |
| `posts` | object[] |  |
| `posts[].name` | string | Pass it to publish_google_post as post_name to edit the post. |
| `posts[].kind` | string | Google topic type, for example STANDARD, EVENT or OFFER. |
| `posts[].editable` | boolean |  |
| `posts[].state` | string \| null | Google state, for example LIVE or REJECTED. |
| `posts[].createdAt` | string \| null |  |
| `posts[].link` | string \| null |  |
| `posts[].text` | string |  |
| `posts[].cta` | LEARN_MORE \| BOOK \| ORDER \| SHOP \| SIGN_UP \| CALL \| null | Button under the post. null when it has none. |
| `posts[].ctaUrl` | string \| null |  |
| `posts[].imageUrl` | string \| null |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/google-posts"
```

### `publish_google_post`

Publish a post on the connected Google Business listing, or replace the text of one that is already there. Send post_id to publish an approved post of the calendar (its text and button go out and the calendar marks it as published), or send text for a post that is not in the calendar. This changes what the public sees on Google, so confirm must be true. Send idempotency_key so a retry does not post twice. Needs Google Business connected.

- Scope: `run`
- REST: `POST /api/account/v1/google-posts`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `post_id` | string | no | Id of an approved calendar post from list_posts. It goes to the business of the post. Do not send text, cta or cta_url with it. |
| `text` | string | no | Post text. Required unless post_id is sent. |
| `cta` | LEARN_MORE \| BOOK \| ORDER \| SHOP \| SIGN_UP \| CALL | no | Button under the post. |
| `cta_url` | string | no | https address for every cta except CALL. |
| `image_url` | string | no | https address of a photo. |
| `post_name` | string | no | name of a post from list_google_posts to edit it. Omit to create a new post. |
| `language` | en \| pt-BR \| es | no | Language for text sent to or read from Google. Default "en". |
| `confirm` | true | yes | Must be true. The post goes public on Google. |
| `profile_id` | string | no | Profile id from list_profiles. The call goes to the Google business the connection works on; a profile that is not that business answers 409 other_business, so the call never lands on another business. |
| `profile_ids` | string[] | no | Instead of profile_id: publish the same text as a new post on each of these connected profiles, up to 20. Not with post_id or post_name. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string | Name of the post on Google. With profile_ids, the first published one. |
| `state` | string \| null | Google state, for example LIVE or PROCESSING. |
| `link` | string \| null |  |
| `text` | string |  |
| `postId` | string \| null | The calendar post that was published, when post_id was sent. |
| `profiles` | object[] | One entry per profile in profile_ids. Empty without profile_ids. |
| `profiles[].profileId` | string |  |
| `profiles[].published` | boolean |  |
| `profiles[].name` | string \| null |  |
| `profiles[].error` | object \| null |  |
| `profiles[].error.code` | string |  |
| `profiles[].error.message` | string \| null |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"confirm":true}' "https://openmapseo.com/api/account/v1/google-posts"
```

### `list_profile_photos`

The photos on the connected Google Business Profile, read from Google, to use as image_url of a calendar post. Free. Needs Google Business connected.

- Scope: `read`
- REST: `GET /api/account/v1/profile-photos`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. The call goes to the Google business the connection works on; a profile that is not that business answers 409 other_business, so the call never lands on another business. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connected` | boolean | false when Google Business Profile is not connected or the connection dropped; photos is then empty. |
| `photos` | object[] |  |
| `photos[].url` | string | Pass it as image_url. |
| `photos[].thumbnailUrl` | string |  |
| `photos[].category` | string \| null | Google photo category, for example EXTERIOR or LOGO. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profile-photos"
```

### `list_reports`

Monthly client reports built so far, newest first, with the public page and PDF links, when each was sent and how many times it was opened.

- Scope: `read`
- REST: `GET /api/account/v1/reports`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Only reports of this profile. Omit for every profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `reports` | object[] |  |
| `reports[].id` | string |  |
| `reports[].profileId` | string |  |
| `reports[].period` | string | Month of the report, YYYY-MM. |
| `reports[].language` | string |  |
| `reports[].builtAt` | string \| null | ISO 8601 date and time, UTC. |
| `reports[].sentAt` | string \| null | ISO 8601 date and time, UTC. |
| `reports[].sentTo` | string \| null | Addresses the report was emailed to. |
| `reports[].openedAt` | string \| null | ISO 8601 date and time, UTC. |
| `reports[].opens` | number |  |
| `reports[].passwordProtected` | boolean | true when the page and the PDF ask for a password. |
| `reports[].pageUrl` | string | Public page a client opens without signing in. |
| `reports[].pdfUrl` | string |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/reports"
```

### `build_report`

Build or rebuild the monthly client report of a profile from the data already stored. Free. Building the same month again replaces the report and keeps its id and links. Returns the public page and PDF links; nothing is emailed.

- Scope: `write`
- REST: `POST /api/account/v1/reports`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `month` | previous \| current | no | previous for last month, current for the month so far. Default "previous". |
| `language` | pt-BR \| en \| es | no | Report language. Omit to use the language of the profile's report schedule. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `profileId` | string |  |
| `period` | string | Month of the report, YYYY-MM. |
| `language` | string |  |
| `builtAt` | string \| null | ISO 8601 date and time, UTC. |
| `sentAt` | string \| null | ISO 8601 date and time, UTC. |
| `sentTo` | string \| null | Addresses the report was emailed to. |
| `openedAt` | string \| null | ISO 8601 date and time, UTC. |
| `opens` | number |  |
| `passwordProtected` | boolean | true when the page and the PDF ask for a password. |
| `pageUrl` | string | Public page a client opens without signing in. |
| `pdfUrl` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/reports"
```

### `get_report_link`

The public share link of one report: the page a client opens without signing in, and its PDF.

- Scope: `read`
- REST: `GET /api/account/v1/reports/{id}/link`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Report id from list_reports. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `period` | string |  |
| `passwordProtected` | boolean | true when the page and the PDF ask for a password. |
| `pageUrl` | string |  |
| `pdfUrl` | string |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/reports/ID/link"
```

### `set_report_password`

Put a password on the public link of one report, or change it. The page and the PDF then ask for it before showing anything. Only a hash is stored, so the password cannot be read back. Free.

- Scope: `write`
- REST: `POST /api/account/v1/reports/{id}/password`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Report id from list_reports. |
| `password` | string | yes | What the client types to open the report. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `period` | string |  |
| `passwordProtected` | boolean | true when the page and the PDF ask for a password. |
| `pageUrl` | string |  |
| `pdfUrl` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"password":"example"}' "https://openmapseo.com/api/account/v1/reports/ID/password"
```

### `clear_report_password`

Remove the password from the public link of one report, so anyone with the link opens it again. Does nothing when the report has no password. Free.

- Scope: `write`
- REST: `POST /api/account/v1/reports/{id}/password/clear`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Report id from list_reports. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `period` | string |  |
| `passwordProtected` | boolean | true when the page and the PDF ask for a password. |
| `pageUrl` | string |  |
| `pdfUrl` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/reports/ID/password/clear"
```

### `list_alerts`

Alerts raised for the account, newest first: negative or new reviews, listing changes, rank drops and suspensions, with where each was sent.

- Scope: `read`
- REST: `GET /api/account/v1/alerts`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `limit` | integer | no |  Default 50. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `last30Days` | object |  |
| `last30Days.total` | number |  |
| `last30Days.critical` | number |  |
| `alerts` | object[] |  |
| `alerts[].id` | string |  |
| `alerts[].kind` | negative_review \| new_review \| listing \| rank \| suspension \| recovered \| campaign_balance \| post_failed \| protection \| other |  |
| `alerts[].severity` | critical \| high \| info |  |
| `alerts[].title` | string |  |
| `alerts[].detail` | map | What changed. The fields depend on kind: before and after for suspension, recovered and listing; author, rating and text for reviews; keyword, before and now for rank. |
| `alerts[].sentVia` | string[] | Channels the alert went out on: email. |
| `alerts[].sendError` | string \| null | no_credits: the balance did not cover an email. |
| `alerts[].read` | boolean |  |
| `alerts[].createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/alerts"
```

### `get_alert_settings`

Alert settings of the account: channels, recipients, which kinds are on, the rating that counts as negative and the rank drop that raises an alert.

- Scope: `read`
- REST: `GET /api/account/v1/alerts/settings`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `emailEnabled` | boolean |  |
| `emailTo` | string[] | Empty to email the account's users. |
| `kinds` | object | Which alerts are on. |
| `kinds.negativeReview` | boolean |  |
| `kinds.newReview` | boolean |  |
| `kinds.listing` | boolean |  |
| `kinds.rank` | boolean |  |
| `kinds.suspension` | boolean |  |
| `negativeRating` | number | Reviews with this rating or lower count as negative. |
| `rankDrop` | number | Positions lost in the grid that raise an alert. |
| `language` | string \| null |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/alerts/settings"
```

### `update_alert_settings`

Change alert settings. Only the fields sent change. Free.

- Scope: `write`
- REST: `POST /api/account/v1/alerts/settings`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `email_enabled` | boolean | no |  |
| `email_to` | string[] | no | Leave empty to email the account's users. |
| `negative_review` | boolean | no |  |
| `new_review` | boolean | no |  |
| `listing` | boolean | no |  |
| `rank` | boolean | no |  |
| `suspension` | boolean | no |  |
| `negative_rating` | integer | no | Reviews with this rating or lower count as negative. |
| `rank_drop` | integer | no | Positions lost in the grid that raise an alert. |
| `language` | pt-BR \| en \| es | no |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `emailEnabled` | boolean |  |
| `emailTo` | string[] | Empty to email the account's users. |
| `kinds` | object | Which alerts are on. |
| `kinds.negativeReview` | boolean |  |
| `kinds.newReview` | boolean |  |
| `kinds.listing` | boolean |  |
| `kinds.rank` | boolean |  |
| `kinds.suspension` | boolean |  |
| `negativeRating` | number | Reviews with this rating or lower count as negative. |
| `rankDrop` | number | Positions lost in the grid that raise an alert. |
| `language` | string \| null |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/alerts/settings"
```

### `mark_alerts_read`

Mark every alert of the account as read. Free.

- Scope: `write`
- REST: `POST /api/account/v1/alerts/read`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `ok` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/alerts/read"
```

### `list_tracking_schedules`

Tracking schedules of a profile: health readings, and one entry per keyword of each grid campaign (id is the campaign id; list_campaigns has the shape, level and credits). They run by themselves and spend credits each time.

- Scope: `read`
- REST: `GET /api/account/v1/tracking`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `schedules` | object[] |  |
| `schedules[].id` | string |  |
| `schedules[].kind` | grid \| health |  |
| `schedules[].frequency` | weekly \| biweekly \| monthly |  |
| `schedules[].keyword` | string \| null | null for kind health. |
| `schedules[].size` | number \| null | Pins per side. null for kind health. |
| `schedules[].active` | boolean |  |
| `schedules[].nextAt` | string \| null | ISO 8601 date and time, UTC. |
| `schedules[].lastAt` | string \| null | ISO 8601 date and time, UTC. |
| `schedules[].lastOk` | boolean \| null | Whether the last run worked. null before the first run. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/tracking"
```

### `set_tracking_schedule`

Turn a tracking schedule on, change it or turn it off for a profile. Each scheduled run spends credits like run_grid or run_health, starting with a first run right away. kind grid saves a campaign with that one keyword at the standard level; use create_campaign for several keywords, another level, spacing or pins. Send frequency off to stop it. Send idempotency_key so a retry cannot start it twice.

- Scope: `run`
- REST: `POST /api/account/v1/tracking`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `kind` | grid \| health | yes |  |
| `frequency` | weekly \| monthly \| off | yes |  |
| `keyword` | string | no | Required for kind grid. |
| `size` | integer | no | Pins per side for kind grid. Required to turn a grid schedule on. |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `schedules` | object[] | Schedules of this kind on the profile after the change. |
| `schedules[].id` | string |  |
| `schedules[].kind` | grid \| health |  |
| `schedules[].frequency` | weekly \| biweekly \| monthly |  |
| `schedules[].keyword` | string \| null | null for kind health. |
| `schedules[].size` | number \| null | Pins per side. null for kind health. |
| `schedules[].active` | boolean |  |
| `schedules[].nextAt` | string \| null | ISO 8601 date and time, UTC. |
| `schedules[].lastAt` | string \| null | ISO 8601 date and time, UTC. |
| `schedules[].lastOk` | boolean \| null | Whether the last run worked. null before the first run. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"kind":"grid","frequency":"weekly"}' "https://openmapseo.com/api/account/v1/tracking"
```

### `list_clients`

Clients of the agency: each groups locations (profiles) and may have a read-only panel link that shows every location with its latest rank grid metrics, health score, rating and last report. Owner or manager key only.

- Scope: `read`
- REST: `GET /api/account/v1/clients`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `clients` | object[] |  |
| `clients[].id` | string |  |
| `clients[].name` | string |  |
| `clients[].locations` | object[] |  |
| `clients[].locations[].id` | string | Profile id. |
| `clients[].locations[].name` | string |  |
| `clients[].locations[].city` | string \| null |  |
| `clients[].panelUrl` | string \| null | Read-only page with every location of the client. null when no link is active. |
| `clients[].sharedAt` | string \| null | When the active link was created. |
| `clients[].createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/clients"
```

### `create_client`

Group locations under a client name. Free. share true also creates the panel link: a long random address anyone can open, with no prices and no edit buttons, that never shows another account's data. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/clients`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | string | yes | Client name, 2 to 80 characters. |
| `profile_ids` | string[] | yes | Profile ids from list_profiles. Ids that are not in the account are left out. |
| `share` | boolean | no | true to create the panel link now. Default false. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `locations` | object[] |  |
| `locations[].id` | string | Profile id. |
| `locations[].name` | string |  |
| `locations[].city` | string \| null |  |
| `panelUrl` | string \| null | Read-only page with every location of the client. null when no link is active. |
| `sharedAt` | string \| null | When the active link was created. |
| `createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"name":"Teeth whitening","profile_ids":["example"]}' "https://openmapseo.com/api/account/v1/clients"
```

### `update_client`

Rename a client or replace its locations. Fields left out keep their value. The panel link stays the same. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/clients/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Client id from list_clients. |
| `name` | string | no | Client name, 2 to 80 characters. |
| `profile_ids` | string[] | no | Profile ids from list_profiles. Ids that are not in the account are left out. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `locations` | object[] |  |
| `locations[].id` | string | Profile id. |
| `locations[].name` | string |  |
| `locations[].city` | string \| null |  |
| `panelUrl` | string \| null | Read-only page with every location of the client. null when no link is active. |
| `sharedAt` | string \| null | When the active link was created. |
| `createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/clients/ID"
```

### `create_client_link`

Create the read-only panel link of a client, or return the active one. Free. After revoke_client_link this makes a new address; the old one stays dead. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/clients/{id}/link`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Client id from list_clients. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `locations` | object[] |  |
| `locations[].id` | string | Profile id. |
| `locations[].name` | string |  |
| `locations[].city` | string \| null |  |
| `panelUrl` | string \| null | Read-only page with every location of the client. null when no link is active. |
| `sharedAt` | string \| null | When the active link was created. |
| `createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/clients/ID/link"
```

### `revoke_client_link`

Turn off the panel link of a client. The address answers 404 from then on. The client and its locations stay. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/clients/{id}/revoke`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Client id from list_clients. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `locations` | object[] |  |
| `locations[].id` | string | Profile id. |
| `locations[].name` | string |  |
| `locations[].city` | string \| null |  |
| `panelUrl` | string \| null | Read-only page with every location of the client. null when no link is active. |
| `sharedAt` | string \| null | When the active link was created. |
| `createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/clients/ID/revoke"
```

### `delete_client`

Delete a client and its panel link. The locations and their data stay. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/clients/{id}/delete`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Client id from list_clients. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `deleted` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/clients/ID/delete"
```

### `list_products`

The products the main business lists in the app, with description, price and whether each is on Google.

- Scope: `read`
- REST: `GET /api/account/v1/products`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `summary` | object |  |
| `summary.listed` | number |  |
| `summary.onGoogle` | number |  |
| `summary.offGoogle` | number |  |
| `summary.withoutDescription` | number |  |
| `products` | object[] |  |
| `products[].id` | string |  |
| `products[].name` | string |  |
| `products[].description` | string |  |
| `products[].price` | string |  |
| `products[].photos` | number | Photos attached in the app. |
| `products[].onGoogle` | boolean | true when the item is also on the Google listing. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/products"
```

### `save_product`

Add a product to the main business's list in the app, or change one when id is sent. With id, only the fields sent change. Free. Nothing is sent to Google.

- Scope: `write`
- REST: `POST /api/account/v1/products`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | no | Id of an item to change. Omit to add a new one. |
| `name` | string | no | Required to add an item. |
| `description` | string | no | Send an empty string to clear it. |
| `price` | string | no | Price as shown to customers, for example $40 or from $25. Send an empty string to clear it. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `description` | string |  |
| `price` | string |  |
| `photos` | number | Photos attached in the app. |
| `onGoogle` | boolean | true when the item is also on the Google listing. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/products"
```

### `delete_product`

Remove a product from the main business's list in the app. Free. Nothing changes on Google.

- Scope: `write`
- REST: `POST /api/account/v1/products/{id}/delete`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `deleted` | true |  |
| `remaining` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/products/ID/delete"
```

### `list_services`

The services the main business lists in the app, with description, price and whether each is on Google.

- Scope: `read`
- REST: `GET /api/account/v1/services`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `summary` | object |  |
| `summary.listed` | number |  |
| `summary.onGoogle` | number |  |
| `summary.offGoogle` | number |  |
| `summary.withoutDescription` | number |  |
| `services` | object[] |  |
| `services[].id` | string |  |
| `services[].name` | string |  |
| `services[].description` | string |  |
| `services[].price` | string |  |
| `services[].photos` | number | Photos attached in the app. |
| `services[].onGoogle` | boolean | true when the item is also on the Google listing. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/services"
```

### `save_service`

Add a service to the main business's list in the app, or change one when id is sent. With id, only the fields sent change. Free. Nothing is sent to Google.

- Scope: `write`
- REST: `POST /api/account/v1/services`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | no | Id of an item to change. Omit to add a new one. |
| `name` | string | no | Required to add an item. |
| `description` | string | no | Send an empty string to clear it. |
| `price` | string | no | Price as shown to customers, for example $40 or from $25. Send an empty string to clear it. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `description` | string |  |
| `price` | string |  |
| `photos` | number | Photos attached in the app. |
| `onGoogle` | boolean | true when the item is also on the Google listing. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/services"
```

### `delete_service`

Remove a service from the main business's list in the app. Free. Nothing changes on Google.

- Scope: `write`
- REST: `POST /api/account/v1/services/{id}/delete`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `deleted` | true |  |
| `remaining` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/services/ID/delete"
```

### `list_team_members`

People with access to the account, their role (owner, manager, analyst or viewer), the profiles a restricted role can see, and open invites. Read only.

- Scope: `read`
- REST: `GET /api/account/v1/team`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `members` | object[] |  |
| `members[].id` | string |  |
| `members[].name` | string \| null |  |
| `members[].email` | string |  |
| `members[].role` | owner \| manager \| analyst \| viewer |  |
| `members[].profileIds` | string[] | Profiles a restricted role can see. Empty for every profile. |
| `members[].since` | string | ISO 8601 date and time, UTC. |
| `invites` | object[] |  |
| `invites[].id` | string |  |
| `invites[].email` | string |  |
| `invites[].role` | owner \| manager \| analyst \| viewer |  |
| `invites[].profileIds` | string[] |  |
| `invites[].state` | pending \| accepted \| expired |  |
| `invites[].expiresAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/team"
```

### `get_brand`

Brand used on client reports: name, logo, colour, contact details and footer. Read only.

- Scope: `read`
- REST: `GET /api/account/v1/brand`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `customized` | boolean | false when the account still uses the default brand. |
| `name` | string |  |
| `logoUrl` | string \| null |  |
| `color` | string | Hex colour. |
| `site` | string \| null |  |
| `email` | string \| null |  |
| `phone` | string \| null |  |
| `footer` | string |  |
| `showsOpenMapSeo` | boolean |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/brand"
```

### `set_main_profile`

Make a profile the main one: the one actions use when profile_id is left out, and the Google business the connection works on when the profile is linked to Google. The business each person opens in the app does not change. Needs a key from an owner or manager. Free.

- Scope: `write`
- REST: `POST /api/account/v1/profiles/{id}/main`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Profile id from list_profiles. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `main` | true |  |
| `googleLinked` | boolean | true when the profile is a business of the Google connection, so Google actions now work on it. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/profiles/ID/main"
```

### `connect_profile`

Add a business profile to the account from its name, city and Google Maps link. Only the first profile of an account becomes the main one. Spends the connectProfile price in get_credits. Send idempotency_key so a retry does not add it twice.

- Scope: `run`
- REST: `POST /api/account/v1/profiles`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | string | no | Business name. Needs 2 characters unless maps_link is sent. Default "". |
| `city` | string | no |  Default "". |
| `maps_link` | string | no | Google Maps link of the business. Default "". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Pass it as profile_id. |
| `name` | string |  |
| `city` | string \| null |  |
| `address` | string \| null |  |
| `phone` | string \| null |  |
| `website` | string \| null |  |
| `category` | string \| null |  |
| `placeId` | string \| null |  |
| `mapsLink` | string \| null |  |
| `main` | boolean |  |
| `lookupFailed` | boolean | true when the business lookup did not answer and the profile keeps what was sent. |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/profiles"
```

### `get_extension_code`

The download address of the Chrome extension, and a pairing code valid for 7 days. Only extension 0.3.0 and older ask for the code: newer ones use the session of the app in the same browser. Free. Only for accounts that may use the extension, as in the app.

- Scope: `write`
- REST: `POST /api/account/v1/extension/code`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `code` | string | For extension 0.3.0 and older. |
| `expiresAt` | string | ISO 8601 date and time, UTC. |
| `downloadUrl` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/extension/code"
```

### `send_bug_report`

Send a bug report to the administrators of this server by email, from the person who created this key. Free. Up to 5 per hour.

- Scope: `write`
- REST: `POST /api/account/v1/bug-reports`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `what_happened` | string | yes |  |
| `where` | dashboard \| profile \| categories \| insights \| preAnalysis \| grid \| reviews \| health \| keywords \| siteAudit \| citations \| domain \| searchConsole \| rankings \| posts \| aiOverview \| reports \| connections \| account \| other | yes | Screen where it happened. |
| `how_often` | always \| sometimes \| once | yes |  |
| `expected` | string | no |  Default "". |
| `steps` | string | no |  Default "". |
| `include_technical` | boolean | no | Add the app version and the profile name. Default true. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `sent` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"what_happened":"example","where":"dashboard","how_often":"always"}' "https://openmapseo.com/api/account/v1/bug-reports"
```

### `get_checkout`

Status of a checkout from create_checkout: open (not paid yet), paid or expired, the credits it added (for a monthly plan, the first month) and the balance now. Send wait_seconds to wait up to 30 seconds for the payment before answering, instead of polling. Works before the first purchase.

- Scope: `read`
- REST: `GET /api/account/v1/checkouts/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | sessionId from create_checkout. |
| `wait_seconds` | integer | no | Wait this long for the payment to land while the checkout is open. Default 0. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `status` | open \| paid \| expired |  |
| `creditsAdded` | number | Credits this checkout added. 0 until they land. |
| `creditsLanded` | boolean | true once the credits are in the balance. A paid checkout lands within seconds. |
| `balance` | number |  |
| `expiresAt` | string \| null | When an open checkout stops working. null once the credits landed. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/checkouts/ID"
```

### `export_lead_search_csv`

The businesses of one lead search as CSV, the same file the app downloads: name, category, address, phone, website, rating, reviews, claimed, Place ID and Google Maps link.

- Scope: `read`
- REST: `GET /api/account/v1/lead-searches/{id}/csv`
- CSV: REST answers the file itself as `text/csv`; MCP returns the CSV text as the tool text and `{ filename, csv }` in `structuredContent`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Search id from list_lead_searches. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `filename` | string |  |
| `csv` | string | The CSV text. REST answers it as text/csv; MCP returns it as the tool text. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/lead-searches/ID/csv"
```

### `export_locations_csv`

Every location of the account as CSV, the same file the app downloads: location, city, category, group, status, health, rating, reviews, last reading and team.

- Scope: `read`
- REST: `GET /api/account/v1/locations/csv`
- CSV: REST answers the file itself as `text/csv`; MCP returns the CSV text as the tool text and `{ filename, csv }` in `structuredContent`.

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `filename` | string |  |
| `csv` | string | The CSV text. REST answers it as text/csv; MCP returns it as the tool text. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/locations/csv"
```

### `get_starter_plan`

The setup answers and the first steps they gave. Free.

- Scope: `read`
- REST: `GET /api/account/v1/starter-plan`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `completed` | boolean |  |
| `hidden` | boolean |  |
| `answers` | object |  |
| `answers.audience` | string \| null |  |
| `answers.businessType` | string \| null |  |
| `answers.keywords` | string[] |  |
| `answers.goal` | string \| null |  |
| `answers.city` | string \| null |  |
| `steps` | object[] |  |
| `steps[].step` | string |  |
| `steps[].title` | string |  |
| `steps[].path` | string |  |
| `steps[].done` | boolean |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/starter-plan"
```

### `save_starter_plan`

Answer the setup questions, check a step off, or hide the plan on Home. Fields left out keep their value. Add the business with connect_profile. Free.

- Scope: `write`
- REST: `POST /api/account/v1/starter-plan`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `audience` | own \| many \| shop \| agency | no |  |
| `business_type` | food \| dent \| health \| beauty \| home \| auto \| law \| retail \| other \| fashion \| decor \| cosmetics \| tech \| grocery \| pet \| otherShop | no |  |
| `keywords` | string[] | no |  |
| `goal` | lead \| rank \| reviews \| ai \| nearby \| rivals \| site | no |  |
| `city` | string | no | Where an agency looks for clients. |
| `done_step` | string | no | step from get_starter_plan. |
| `hide` | true | no |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `completed` | boolean |  |
| `hidden` | boolean |  |
| `answers` | object |  |
| `answers.audience` | string \| null |  |
| `answers.businessType` | string \| null |  |
| `answers.keywords` | string[] |  |
| `answers.goal` | string \| null |  |
| `answers.city` | string \| null |  |
| `steps` | object[] |  |
| `steps[].step` | string |  |
| `steps[].title` | string |  |
| `steps[].path` | string |  |
| `steps[].done` | boolean |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/starter-plan"
```

### `preview_google_listing`

Check an edit of the Google listing (description, opening hours, services) and get the signature that save_google_listing needs. Free. Nothing is sent to Google.

- Scope: `run`
- REST: `POST /api/account/v1/google-listing/preview`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `description` | string | no | The business description. Send an empty string to clear it. |
| `hours` | object[] | no | Every opening period of the week. Up to 3 per day. Send an empty list to remove the hours. |
| `services` | object[] | no | The full list of free-form services. Services Google keeps in its own catalogue stay as they are. |
| `profile_id` | string | no | Profile id from list_profiles. Omit it for the main profile. The call goes to the Google business linked to this profile; a profile with no Google link answers 409 no_google_link. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `edit` | object | The edit as it will be sent, after clean-up. |
| `edit.description` | string | Optional. |
| `edit.hours` | object[] | Optional. |
| `edit.hours[].day` | MONDAY \| TUESDAY \| WEDNESDAY \| THURSDAY \| FRIDAY \| SATURDAY \| SUNDAY |  |
| `edit.hours[].opens` | string |  |
| `edit.hours[].closes` | string |  |
| `edit.services` | object[] | Optional. |
| `edit.services[].name` | string |  |
| `edit.services[].description` | string |  |
| `signature` | string | Pass it to save_google_listing with the same edit and the same profile_id. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/google-listing/preview"
```

### `save_google_listing`

Save an edit of the Google listing that preview_google_listing checked. Send the same fields and its signature. This changes what the public sees on Google, so confirm must be true. Needs Google Business connected.

- Scope: `run`
- REST: `POST /api/account/v1/google-listing`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `description` | string | no | The business description. Send an empty string to clear it. |
| `hours` | object[] | no | Every opening period of the week. Up to 3 per day. Send an empty list to remove the hours. |
| `services` | object[] | no | The full list of free-form services. Services Google keeps in its own catalogue stay as they are. |
| `signature` | string | yes | signature from preview_google_listing for this same edit. |
| `confirm` | true | yes | Must be true. The change goes public on Google. |
| `language` | en \| pt-BR \| es | no | Language for text sent to or read from Google. Default "en". |
| `profile_id` | string | no | Profile id from list_profiles. Omit it for the main profile. The call goes to the Google business linked to this profile; a profile with no Google link answers 409 no_google_link. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `listing` | object | The listing as Google has it after the change. |
| `listing.title` | string |  |
| `listing.description` | string |  |
| `listing.category` | string \| null |  |
| `listing.hours` | object[] |  |
| `listing.hours[].day` | MONDAY \| TUESDAY \| WEDNESDAY \| THURSDAY \| FRIDAY \| SATURDAY \| SUNDAY |  |
| `listing.hours[].opens` | string |  |
| `listing.hours[].closes` | string |  |
| `listing.services` | object[] |  |
| `listing.services[].name` | string |  |
| `listing.services[].description` | string |  |
| `listing.structuredServices` | number |  |
| `listing.servicesEditable` | boolean |  |
| `listing.mapsLink` | string \| null |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"signature":"example","confirm":true}' "https://openmapseo.com/api/account/v1/google-listing"
```

### `import_google_services`

Add the services that are on the Google listing but missing from the app's service list. Free. Nothing changes on Google. Needs Google Business connected.

- Scope: `write`
- REST: `POST /api/account/v1/services/import`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `language` | en \| pt-BR \| es | no | Language for text sent to or read from Google. Default "en". |
| `profile_id` | string | no | Profile id from list_profiles. Omit it for the main profile. The call goes to the Google business linked to this profile; a profile with no Google link answers 409 no_google_link. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `added` | number | Services added to the app list. |
| `onGoogle` | number | Free-form services on the Google listing. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/services/import"
```

### `preview_google_services`

Compare the app's service list with the Google listing and get the full list to send, with the signature send_google_services needs. Free. Nothing changes on Google. Answers 409 nothing_changed when every service is already there.

- Scope: `run`
- REST: `POST /api/account/v1/services/google/preview`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `language` | en \| pt-BR \| es | no | Language for text sent to or read from Google. Default "en". |
| `profile_id` | string | no | Profile id from list_profiles. Omit it for the main profile. The call goes to the Google business linked to this profile; a profile with no Google link answers 409 no_google_link. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `newServices` | object[] | Services of the app list that Google does not have yet. |
| `newServices[].name` | string |  |
| `newServices[].description` | string |  |
| `onGoogle` | number |  |
| `structuredServices` | number |  |
| `services` | object[] | The full list to send to send_google_services. |
| `services[].name` | string |  |
| `services[].description` | string |  |
| `signature` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/services/google/preview"
```

### `send_google_services`

Send the service list that preview_google_services returned to the Google listing. This changes what the public sees on Google, so confirm must be true. Needs Google Business connected.

- Scope: `run`
- REST: `POST /api/account/v1/services/google`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `services` | object[] | yes | services from preview_google_services, unchanged. |
| `signature` | string | yes |  |
| `confirm` | true | yes | Must be true. The services go public on Google. |
| `language` | en \| pt-BR \| es | no | Language for text sent to or read from Google. Default "en". |
| `profile_id` | string | no | Profile id from list_profiles. Omit it for the main profile. The call goes to the Google business linked to this profile; a profile with no Google link answers 409 no_google_link. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `listing` | object |  |
| `listing.title` | string |  |
| `listing.description` | string |  |
| `listing.category` | string \| null |  |
| `listing.hours` | object[] |  |
| `listing.hours[].day` | MONDAY \| TUESDAY \| WEDNESDAY \| THURSDAY \| FRIDAY \| SATURDAY \| SUNDAY |  |
| `listing.hours[].opens` | string |  |
| `listing.hours[].closes` | string |  |
| `listing.services` | object[] |  |
| `listing.services[].name` | string |  |
| `listing.services[].description` | string |  |
| `listing.structuredServices` | number |  |
| `listing.servicesEditable` | boolean |  |
| `listing.mapsLink` | string \| null |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"services":["example"],"signature":"example","confirm":true}' "https://openmapseo.com/api/account/v1/services/google"
```

### `list_protection`

Profile protection of every profile the account's Google connection manages: status, automatic restore, last hourly check, open differences and credits a month. The monthly price is 10 credits per profile, or 12 with automatic restore. These are regular prices; a launch discount may lower them, and get_credits has the price in force. The prices field of the answer has the price in force.

- Scope: `read`
- REST: `GET /api/account/v1/protection`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connected` | boolean | false when Google Business Profile is not connected; nothing can be protected then. |
| `prices` | object |  |
| `prices.perMonth` | number |  |
| `prices.perMonthWithAutoRestore` | number |  |
| `prices.periodDays` | number |  |
| `prices.autoRestoresPerDay` | number |  |
| `profiles` | object[] |  |
| `profiles[].profileId` | string |  |
| `profiles[].name` | string |  |
| `profiles[].city` | string \| null |  |
| `profiles[].status` | on \| off \| paused \| none | on: watched every hour. paused: the monthly charge failed for lack of balance. off: turned off. none: never turned on. |
| `profiles[].pausedForBalance` | boolean |  |
| `profiles[].autoRestore` | boolean | true: each difference is restored in the next hourly check, up to 5 a day per profile, with an alert each time. |
| `profiles[].lastCheckAt` | string \| null | ISO 8601 date and time, UTC. |
| `profiles[].lastCheckError` | string \| null | Error code of the last check, null when it worked. |
| `profiles[].openChanges` | number | Differences from the approved version that wait for keep_profile_change or restore_profile_change. |
| `profiles[].creditsPerMonth` | number | What the next monthly charge costs for this profile. |
| `profiles[].paidThrough` | string \| null | End of the period already paid. |
| `profiles[].approvedAt` | string \| null | When the approved version was last saved. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/protection"
```

### `enable_protection`

Turn profile protection on for a profile: saves the profile as it is now on Google as the approved version and checks it every hour. Costs 10 credits a month per profile, or 12 credits a month with auto_restore, charged when protection is turned on and every 30 days while it stays on. These are regular prices; a launch discount may lower them, and get_credits has the price in force. Calling it on a protected profile only changes auto_restore; turning auto_restore on mid-period charges the difference.

- Scope: `run`
- REST: `POST /api/account/v1/protection/enable`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |
| `profile_id` | string | yes | Profile id from list_protection or list_profiles. Only profiles that the account's Google connection manages can be protected. |
| `auto_restore` | boolean | no | Restore each difference automatically in the next hourly check, up to 5 a day. Default false. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `charged` | number | Credits charged by this call. 0 when the period was already paid. |
| `protection` | object |  |
| `protection.profileId` | string |  |
| `protection.name` | string |  |
| `protection.city` | string \| null |  |
| `protection.status` | on \| off \| paused \| none | on: watched every hour. paused: the monthly charge failed for lack of balance. off: turned off. none: never turned on. |
| `protection.pausedForBalance` | boolean |  |
| `protection.autoRestore` | boolean | true: each difference is restored in the next hourly check, up to 5 a day per profile, with an alert each time. |
| `protection.lastCheckAt` | string \| null | ISO 8601 date and time, UTC. |
| `protection.lastCheckError` | string \| null | Error code of the last check, null when it worked. |
| `protection.openChanges` | number | Differences from the approved version that wait for keep_profile_change or restore_profile_change. |
| `protection.creditsPerMonth` | number | What the next monthly charge costs for this profile. |
| `protection.paidThrough` | string \| null | End of the period already paid. |
| `protection.approvedAt` | string \| null | When the approved version was last saved. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"profile_id":"example"}' "https://openmapseo.com/api/account/v1/protection/enable"
```

### `disable_protection`

Turn profile protection off for a profile. Checks stop at once. The days already paid are not refunded; turning it on again before paidThrough costs nothing.

- Scope: `write`
- REST: `POST /api/account/v1/protection/disable`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | yes | Profile id from list_protection or list_profiles. Only profiles that the account's Google connection manages can be protected. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `protection` | object |  |
| `protection.profileId` | string |  |
| `protection.name` | string |  |
| `protection.city` | string \| null |  |
| `protection.status` | on \| off \| paused \| none | on: watched every hour. paused: the monthly charge failed for lack of balance. off: turned off. none: never turned on. |
| `protection.pausedForBalance` | boolean |  |
| `protection.autoRestore` | boolean | true: each difference is restored in the next hourly check, up to 5 a day per profile, with an alert each time. |
| `protection.lastCheckAt` | string \| null | ISO 8601 date and time, UTC. |
| `protection.lastCheckError` | string \| null | Error code of the last check, null when it worked. |
| `protection.openChanges` | number | Differences from the approved version that wait for keep_profile_change or restore_profile_change. |
| `protection.creditsPerMonth` | number | What the next monthly charge costs for this profile. |
| `protection.paidThrough` | string \| null | End of the period already paid. |
| `protection.approvedAt` | string \| null | When the approved version was last saved. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"profile_id":"example"}' "https://openmapseo.com/api/account/v1/protection/disable"
```

### `check_protection`

Check protected profiles against Google now instead of waiting for the hourly check, as Check now in the app. Send profile_id for one profile, or leave it out for every protected profile the key can see. Differences found wait in list_profile_changes, or are restored when auto_restore is on. Free, except that a profile whose paid 30-day period ended renews at its monthly price, as in the hourly check. Once a minute per profile.

- Scope: `write`
- REST: `POST /api/account/v1/protection/check`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Only this profile. Omit to check every protected profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `checked` | number | Profiles read from Google. |
| `changes` | number | New differences found. |
| `creditsCharged` | number | Monthly renewals charged by this check. |
| `errors` | object[] | Profiles that could not be checked, with the reason code. |
| `errors[].profileId` | string |  |
| `errors[].code` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/protection/check"
```

### `list_profile_changes`

Differences found between protected profiles and their approved versions, field by field, with who made them when Google tells (google or manager). Open ones wait for keep_profile_change or restore_profile_change. Protected profiles are checked every hour.

- Scope: `read`
- REST: `GET /api/account/v1/protection/changes`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Only changes of this profile. Omit for every profile. |
| `status` | open \| all | no | open: only differences that wait for a decision. all: also the last ones kept, restored or cleared. Default "open". |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `changes` | object[] |  |
| `changes[].id` | string | Pass it as change_id. |
| `changes[].profileId` | string |  |
| `changes[].field` | title \| categories \| phone \| website \| address \| hours \| description \| openStatus \| attributes |  |
| `changes[].source` | google \| manager | google: Google suggested the edit and waits for the owner's review. manager: someone with access to the profile, or another tool, edited it. |
| `changes[].status` | open \| restoring \| keeping \| restored \| kept \| failed \| cleared | open and failed wait for a decision. restoring and keeping are in progress. restored, kept and cleared are done; cleared means the profile went back to the approved version by itself. |
| `changes[].approved` | string[] | The approved value, as text lines. |
| `changes[].current` | string[] | The value found on Google, as text lines. |
| `changes[].attempts` | number | Restore attempts so far. |
| `changes[].error` | object \| null |  |
| `changes[].error.code` | string |  |
| `changes[].error.text` | string \| null | Google's own message, when it sent one. |
| `changes[].detectedAt` | string | ISO 8601 date and time, UTC. |
| `changes[].resolvedAt` | string \| null | ISO 8601 date and time, UTC. |
| `changes[].resolvedBy` | owner \| auto \| api \| null |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/protection/changes"
```

### `keep_profile_change`

Keep a change found by profile protection: its value becomes the approved version. For a change suggested by Google this also accepts Google's version on the profile. Safe to call twice; the second call answers the same status.

- Scope: `write`
- REST: `POST /api/account/v1/protection/changes/{change_id}/keep`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `change_id` | string | yes | Change id from list_profile_changes. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `status` | open \| restoring \| keeping \| restored \| kept \| failed \| cleared |  |
| `googleUpdated` | boolean | true when Google was written to accept its own suggestion. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/protection/changes/CHANGE_ID/keep"
```

### `restore_profile_change`

Restore a change found by profile protection: writes the approved value back to the profile on Google, or rejects Google's suggestion. Reads the profile first and writes only if it still differs, so a second call never writes twice. Google's error is returned when it refuses.

- Scope: `write`
- REST: `POST /api/account/v1/protection/changes/{change_id}/restore`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `change_id` | string | yes | Change id from list_profile_changes. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `status` | open \| restoring \| keeping \| restored \| kept \| failed \| cleared |  |
| `googleUpdated` | boolean | false when the profile already matched the approved version, so nothing was written. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/protection/changes/CHANGE_ID/restore"
```

### `update_profile_fields`

Change the name, primary phone, website, categories, description, address, service areas or attributes of a Google Business Profile that the account's Google connection manages. Free. Start with dry_run true to see each change next to the value on Google now; then send the same fields with confirm true to write them. A name or address change can make Google ask the owner to verify the business again. When profile protection is on, the new values become the approved version, so protection keeps them. Every write is logged in list_profile_edits.

- Scope: `write`
- REST: `POST /api/account/v1/profile/fields`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `name` | string | no | Business name exactly as it appears on the storefront. |
| `phone` | string | no | Primary phone. An empty string removes it. Additional phones stay as they are. |
| `website` | string | no | Website address. https:// is added when missing. An empty string removes it. |
| `primary_category` | string | no | Google category id, such as categories/gcid:bakery or gcid:bakery. search_google_categories has the ids. |
| `additional_categories` | string[] | no | The full list of additional categories, up to 9. Send an empty list to remove them. |
| `description` | string | no | Business description, up to 750 characters, with no links, phone numbers, prices or promotions. write_business_description writes options with AI. |
| `address` | object | no | The storefront address. The country stays the one on Google. Google may ask the owner to verify the business again. |
| `hide_address` | boolean | no | true hides the address from customers and keeps only the service areas (the profile needs at least one). false shows it again; send address too when it was hidden. |
| `keep_service_areas` | string[] | no | Service areas to keep, by name or place id, from get_profile_address. Areas left out are removed. New areas are added on Google. |
| `attributes` | object | no | Attribute id from list_profile_attributes mapped to its new value: true or false, one choice, a list of choices, a link, or null to clear it. Attributes left out stay as they are. |
| `dry_run` | boolean \| true \| false | no | true to only compare with Google; nothing is written. |
| `confirm` | boolean \| true \| false | no | Must be true to write. The change goes public on Google. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `dryRun` | boolean |  |
| `changes` | object[] | Only the fields whose value changes. |
| `changes[].field` | name \| phone \| website \| categories \| description \| address \| service_areas \| attributes |  |
| `changes[].before` | string[] | The value on Google now, as text lines. Categories list the primary one first. |
| `changes[].after` | string[] | The value after the change, as text lines. |
| `reverificationRisk` | boolean | true when the name or the address changes: Google may ask the owner to verify the business again. |
| `written` | (name \| phone \| website \| categories \| description \| address \| service_areas \| attributes)[] | Fields written to Google. Empty on a dry run. |
| `protectionUpdated` | boolean | true when profile protection now approves the new values. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/profile/fields"
```

### `write_business_description`

Write a profile's Google description. Without text, AI writes 3 options from name, categories, services, products and city in the profile's language, under Google's rules (750 characters, no links, phones, prices or promotions); costs 1 credit (reviewDraft in get_credits), refunded on failure, nothing written. These are regular prices; a launch discount may lower them, and get_credits has the price in force. With text: dry_run true compares with Google, confirm true writes it, both free; the edit is logged and protection approves it.

- Scope: `write`
- REST: `POST /api/account/v1/profile/description`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `text` | string | no | The description to compare or write. Omit it to get 3 AI options. |
| `notes` | string | no | Facts for the AI to use, such as a wood oven or free parking. Only used without text. |
| `language` | auto \| en \| pt-BR \| es | no | Language of the options. auto follows the profile's country on Google. Default "auto". |
| `dry_run` | boolean \| true \| false | no | With text: true to only compare with Google; nothing is written. |
| `confirm` | boolean \| true \| false | no | With text: must be true to write. The description goes public on Google. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `options` | string[] | AI options when text was not sent. Empty otherwise. |
| `language` | en \| pt-BR \| es \| null | Language of the options. null when text was sent. |
| `creditsCharged` | number |  |
| `changes` | object[] | The description now on Google next to the new one. Empty when no text was sent. |
| `changes[].field` | name \| phone \| website \| categories \| description \| address \| service_areas \| attributes |  |
| `changes[].before` | string[] | The value on Google now, as text lines. Categories list the primary one first. |
| `changes[].after` | string[] | The value after the change, as text lines. |
| `written` | boolean | true when the description was written to Google. |
| `protectionUpdated` | boolean | true when profile protection now approves the new description. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/profile/description"
```

### `list_profile_edits`

Edits of the name, phone, website, categories, description, address, service areas and attributes made from the app or with update_profile_fields: who made each one, when, and the value before and after. Newest first.

- Scope: `read`
- REST: `GET /api/account/v1/profile/edits`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `edits` | object[] |  |
| `edits[].id` | string |  |
| `edits[].field` | name \| phone \| website \| categories \| description \| address \| service_areas \| attributes |  |
| `edits[].before` | string[] |  |
| `edits[].after` | string[] |  |
| `edits[].by` | string | Name of the person, or of the API key's owner. |
| `edits[].via` | app \| api |  |
| `edits[].at` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profile/edits"
```

### `search_google_categories`

Find Google category ids by name for update_profile_fields, in the profile's country. Free.

- Scope: `read`
- REST: `GET /api/account/v1/profile/categories`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `query` | string | yes | Part of the category name, such as bakery. |
| `language` | en \| pt-BR \| es | no | Language of the category names. Default "en". |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `categories` | object[] |  |
| `categories[].id` | string | Pass it as primary_category or in additional_categories. |
| `categories[].name` | string |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profile/categories?query=example"
```

### `list_profile_attributes`

Attributes Google offers for a profile's category, such as Wi-Fi, wheelchair access or a menu link, in the profile's language, with the value set now. Free. Change them with update_profile_fields and attributes.

- Scope: `read`
- REST: `GET /api/account/v1/profile/attributes`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `language` | string | Language of the names, from the profile on Google. |
| `attributes` | object[] |  |
| `attributes[].id` | string | Pass it as a key of attributes in update_profile_fields. |
| `attributes[].name` | string |  |
| `attributes[].group` | string |  |
| `attributes[].type` | boolean \| choice \| choices \| url |  |
| `attributes[].choices` | object[] | Values for choice and choices. Empty otherwise. |
| `attributes[].choices[].value` | string |  |
| `attributes[].choices[].name` | string |  |
| `attributes[].value` | boolean \| string \| string[] \| null | Value on Google now. null when it is not set. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profile/attributes"
```

### `get_profile_address`

The storefront address and service areas of a profile, read live from Google, as update_profile_fields takes them. Free.

- Scope: `read`
- REST: `GET /api/account/v1/profile/address`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `address` | object \| null | null when the profile has no address or hides it. |
| `address.lines` | string[] |  |
| `address.district` | string \| null |  |
| `address.city` | string \| null |  |
| `address.state` | string \| null |  |
| `address.postal_code` | string \| null |  |
| `address.country` | string \| null |  |
| `addressHidden` | boolean | true when customers see only the service areas. |
| `serviceAreas` | object[] |  |
| `serviceAreas[].name` | string |  |
| `serviceAreas[].placeId` | string \| null |  |
| `pendingOnGoogle` | boolean | true while Google still reviews an earlier address change. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profile/address"
```

### `get_profile_recommendations`

The stored What to do next list of a profile: 5 to 8 actions built by AI from its latest stored readings (health, grids, reviews, posts, insights, competitors), each with the app screen that does it. Free. upToDate says whether new readings arrived since it was built.

- Scope: `read`
- REST: `GET /api/account/v1/profile/recommendations`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `actions` | object[] | 5 to 8 actions, most impact first. Empty until run_profile_recommendations runs. |
| `actions[].title` | string |  |
| `actions[].detail` | string | Why, citing the reading that motivates it. |
| `actions[].screen` | profile \| categories \| services \| products \| posts \| reviews \| reviewCard \| grid \| campaigns \| competitors \| citations \| siteAudit \| health \| insights \| keywords \| protection | Screen of the app that does it. |
| `actions[].path` | string | Path of that screen in the app, such as /app/posts. |
| `language` | en \| pt-BR \| es \| null |  |
| `builtAt` | string \| null | ISO 8601 date and time, UTC. |
| `upToDate` | boolean | true when no reading arrived after the list was built, so running again answers the same list for free. |
| `hasReadings` | boolean | false when the profile has no stored reading to build from. |
| `creditsCharged` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profile/recommendations"
```

### `run_profile_recommendations`

Build the What to do next list of a profile with AI from its latest stored readings. Makes no new paid read. Costs 1 credit (reviewDraft in get_credits); These are regular prices; a launch discount may lower them, and get_credits has the price in force. The list is kept per profile: while no new reading arrives, running again in the same language answers the kept list for free. A failed run is not charged. The monthly report shows the list when its language matches.

- Scope: `run`
- REST: `POST /api/account/v1/profile/recommendations`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `language` | en \| pt-BR \| es | no | Language of the actions. Default "en". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `actions` | object[] | 5 to 8 actions, most impact first. Empty until run_profile_recommendations runs. |
| `actions[].title` | string |  |
| `actions[].detail` | string | Why, citing the reading that motivates it. |
| `actions[].screen` | profile \| categories \| services \| products \| posts \| reviews \| reviewCard \| grid \| campaigns \| competitors \| citations \| siteAudit \| health \| insights \| keywords \| protection | Screen of the app that does it. |
| `actions[].path` | string | Path of that screen in the app, such as /app/posts. |
| `language` | en \| pt-BR \| es \| null |  |
| `builtAt` | string \| null | ISO 8601 date and time, UTC. |
| `upToDate` | boolean | true when no reading arrived after the list was built, so running again answers the same list for free. |
| `hasReadings` | boolean | false when the profile has no stored reading to build from. |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/profile/recommendations"
```

### `calculate_review_goal`

How many new five-star reviews take a rating to a target, and how the profile compares with its top 3 stored competitors. Free, no AI. Leave rating and review_count out to use the profile's stored values; the comparison needs a stored competitors reading (run_competitors).

- Scope: `read`
- REST: `GET /api/account/v1/reviews/goal`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `rating` | number | no | Current rating. Omit to use the profile's. |
| `review_count` | integer | no | Current number of reviews. Omit to use the profile's. |
| `target_rating` | number | no | Rating to reach. Default 4.8. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `rating` | number |  |
| `reviewCount` | number |  |
| `targetRating` | number |  |
| `fiveStarReviewsNeeded` | number \| null | null when the target is out of reach (5.0 with any review below five stars). |
| `reachable` | boolean |  |
| `averageAfter` | number | Average after those reviews, to 2 decimals. |
| `competitors` | object[] |  |
| `competitors[].name` | string |  |
| `competitors[].rating` | number |  |
| `competitors[].reviewCount` | number |  |
| `competitors[].fiveStarReviewsToMatchRating` | number \| null |  |
| `competitors[].reviewsToPassCount` | number |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/reviews/goal"
```

### `create_proposal`

Build a branded proposal PDF for a prospect from a stored pre-analysis (pre_analysis_id from run_pre_analysis) or from a profile of the account (profile_id): health score and gaps, grid ranks, reviews against the top 3 competitors and the top 5 stored What to do next actions, then the agency's own plan and price as free text. Free: it reads stored data only and makes no paid read. The agency brand from get_brand goes on it. Answers a public page and PDF link, noindex, that revoke_proposal_link turns off.

- Scope: `write`
- REST: `POST /api/account/v1/proposals`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `pre_analysis_id` | string | no | preAnalysisId from run_pre_analysis. Takes the place of profile_id. |
| `prospect_name` | string | no | Name on the cover. Omit for the business name. |
| `language` | en \| pt-BR \| es | no |  Default "en". |
| `plan_name` | string | no |  |
| `price` | string | no | The agency's price as text, such as R$ 890. |
| `period` | string | no | Such as per month. |
| `includes` | string[] | no | What the plan includes, one item each. |
| `notes` | string | no |  |
| `valid_until` | string | no | Validity as text, such as January 31. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `prospectName` | string |  |
| `source` | profile \| pre_analysis |  |
| `profileId` | string \| null |  |
| `preAnalysisId` | string \| null |  |
| `language` | en \| pt-BR \| es |  |
| `shared` | boolean | false after revoke_proposal_link. |
| `pageUrl` | string \| null | Public page with the proposal, noindex. null after revoke_proposal_link. |
| `pdfUrl` | string \| null | Public PDF of the proposal. null after revoke_proposal_link. |
| `createdAt` | string | ISO 8601 date and time, UTC. |
| `revokedAt` | string \| null | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/proposals"
```

### `list_proposals`

Proposals of the account, newest first, with their public page and PDF links while shared. Free.

- Scope: `read`
- REST: `GET /api/account/v1/proposals`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `proposals` | object[] |  |
| `proposals[].id` | string |  |
| `proposals[].prospectName` | string |  |
| `proposals[].source` | profile \| pre_analysis |  |
| `proposals[].profileId` | string \| null |  |
| `proposals[].preAnalysisId` | string \| null |  |
| `proposals[].language` | en \| pt-BR \| es |  |
| `proposals[].shared` | boolean | false after revoke_proposal_link. |
| `proposals[].pageUrl` | string \| null | Public page with the proposal, noindex. null after revoke_proposal_link. |
| `proposals[].pdfUrl` | string \| null | Public PDF of the proposal. null after revoke_proposal_link. |
| `proposals[].createdAt` | string | ISO 8601 date and time, UTC. |
| `proposals[].revokedAt` | string \| null | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/proposals"
```

### `revoke_proposal_link`

Turn off the public page and PDF of a proposal. The address answers 404 from then on; the proposal stays in list_proposals and the owner can still download it in the app. Free.

- Scope: `write`
- REST: `POST /api/account/v1/proposals/{id}/revoke`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Proposal id from list_proposals. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `prospectName` | string |  |
| `source` | profile \| pre_analysis |  |
| `profileId` | string \| null |  |
| `preAnalysisId` | string \| null |  |
| `language` | en \| pt-BR \| es |  |
| `shared` | boolean | false after revoke_proposal_link. |
| `pageUrl` | string \| null | Public page with the proposal, noindex. null after revoke_proposal_link. |
| `pdfUrl` | string \| null | Public PDF of the proposal. null after revoke_proposal_link. |
| `createdAt` | string | ISO 8601 date and time, UTC. |
| `revokedAt` | string \| null | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/proposals/ID/revoke"
```

### `suggest_keywords`

8 to 12 keyword ideas for a grid or a campaign of a profile, free, from data the account already has: the primary and additional categories, the services and products, the Google searches stored from the insights with their counts, and the keywords already tracked. The business name is left out.

- Scope: `read`
- REST: `GET /api/account/v1/keywords/suggestions`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `suggestions` | object[] |  |
| `suggestions[].keyword` | string |  |
| `suggestions[].source` | category \| searchTerm \| service \| product \| tracked \| list \| ai | category, searchTerm (a search Google showed the profile for), service, product, tracked (already in a grid, campaign or organic rank), list or ai. |
| `suggestions[].searches` | number \| null | Searches that showed the profile in the stored insights of the last 6 months. null when unknown or hidden by Google. |
| `suggestions[].searchesBelow` | number \| null | Google hides small counts: the searches were below this number. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/keywords/suggestions"
```

### `suggest_keywords_ai`

Up to 12 more keyword ideas for a profile, written by AI from its name, category, city and services, leaving out the ones suggest_keywords already gives. Costs 1 credit (reviewDraft in get_credits); These are regular prices; a launch discount may lower them, and get_credits has the price in force. A failed call is refunded.

- Scope: `run`
- REST: `POST /api/account/v1/keywords/suggestions/ai`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `language` | en \| pt-BR \| es | no | Language of the ideas. Default "en". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object |  |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `ideas` | string[] |  |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/keywords/suggestions/ai"
```

### `get_keyword_volume`

Monthly Google Ads search volume and CPC for up to 100 keywords, in the city of a profile when Google Ads has it, otherwise the country. Send country, without a profile, to measure a whole country for an online store. One read costs 18 credits (keywordVolume in get_credits) whatever the number of keywords; These are regular prices; a launch discount may lower them, and get_credits has the price in force. A failed read is refunded and the reads count in the daily keyword limit.

- Scope: `run`
- REST: `POST /api/account/v1/keywords/volume`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `keywords` | string[] | yes |  |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `country` | string | no | Two-letter code, for example BR. Omit to measure the profile's city. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `volumeLevel` | city \| country |  |
| `keywords` | object[] |  |
| `keywords[].keyword` | string |  |
| `keywords[].monthlySearches` | number \| null | null when Google Ads has too few searches to show. |
| `keywords[].cpc` | number \| null | Average cost per click in US dollars. null when unknown. |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"keywords":["dentist near me"]}' "https://openmapseo.com/api/account/v1/keywords/volume"
```

### `list_keyword_lists`

Saved keyword lists of the account, newest change first, with how many keywords each has. Free.

- Scope: `read`
- REST: `GET /api/account/v1/keyword-lists`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `lists` | object[] |  |
| `lists[].id` | string |  |
| `lists[].name` | string |  |
| `lists[].profileId` | string \| null | Profile the list belongs to. null for a list of the whole account. |
| `lists[].country` | string \| null | Country its searches are measured in. null for the city of the profile. |
| `lists[].keywordCount` | number |  |
| `lists[].withVolume` | number | Keywords with a known monthly search volume. |
| `lists[].createdAt` | string | ISO 8601 date and time, UTC. |
| `lists[].updatedAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/keyword-lists"
```

### `get_keyword_list`

One keyword list with its keywords, the monthly searches and CPC when known, the free groups by intent, and the AI groups when they were built. Free.

- Scope: `read`
- REST: `GET /api/account/v1/keyword-lists/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | List id from list_keyword_lists. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `profileId` | string \| null | Profile the list belongs to. null for a list of the whole account. |
| `country` | string \| null | Country its searches are measured in. null for the city of the profile. |
| `keywordCount` | number |  |
| `withVolume` | number | Keywords with a known monthly search volume. |
| `createdAt` | string | ISO 8601 date and time, UTC. |
| `updatedAt` | string | ISO 8601 date and time, UTC. |
| `keywords` | object[] |  |
| `keywords[].keyword` | string |  |
| `keywords[].monthlySearches` | number \| null | null when unknown; 0 when Google Ads showed too few searches. |
| `keywords[].cpc` | number \| null |  |
| `clusters` | object[] | Free grouping by shared words, the city and near me. Always up to date. |
| `clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `clusters[].keywords` | string[] |  |
| `clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `aiClusters` | object \| null | Groups from cluster_keyword_list with method ai. null until it runs, and again after the keywords change. |
| `aiClusters.clusters` | object[] |  |
| `aiClusters.clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `aiClusters.clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `aiClusters.clusters[].keywords` | string[] |  |
| `aiClusters.clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `aiClusters.language` | string |  |
| `aiClusters.builtAt` | string | ISO 8601 date and time, UTC. |
| `appUrl` | string | The list in the app, for a signed-in member. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/keyword-lists/ID"
```

### `create_keyword_list`

Create a keyword list, optionally tied to a profile and filled with keywords (from research_keywords, suggest_keywords or your own). Up to 50 lists per account and 500 keywords per list; repeats that differ only in case or accents are kept once. Free.

- Scope: `write`
- REST: `POST /api/account/v1/keyword-lists`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | string | yes |  |
| `profile_id` | string | no | Profile id from list_profiles. Omit for a list of the whole account; its volume reads use the main profile's city. |
| `country` | string | no | Two-letter code, for keywords from market online. |
| `keywords` | string \| object[] | no |  |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `profileId` | string \| null | Profile the list belongs to. null for a list of the whole account. |
| `country` | string \| null | Country its searches are measured in. null for the city of the profile. |
| `keywordCount` | number |  |
| `withVolume` | number | Keywords with a known monthly search volume. |
| `createdAt` | string | ISO 8601 date and time, UTC. |
| `updatedAt` | string | ISO 8601 date and time, UTC. |
| `keywords` | object[] |  |
| `keywords[].keyword` | string |  |
| `keywords[].monthlySearches` | number \| null | null when unknown; 0 when Google Ads showed too few searches. |
| `keywords[].cpc` | number \| null |  |
| `clusters` | object[] | Free grouping by shared words, the city and near me. Always up to date. |
| `clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `clusters[].keywords` | string[] |  |
| `clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `aiClusters` | object \| null | Groups from cluster_keyword_list with method ai. null until it runs, and again after the keywords change. |
| `aiClusters.clusters` | object[] |  |
| `aiClusters.clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `aiClusters.clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `aiClusters.clusters[].keywords` | string[] |  |
| `aiClusters.clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `aiClusters.language` | string |  |
| `aiClusters.builtAt` | string | ISO 8601 date and time, UTC. |
| `appUrl` | string | The list in the app, for a signed-in member. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"name":"Teeth whitening"}' "https://openmapseo.com/api/account/v1/keyword-lists"
```

### `update_keyword_list`

Rename a keyword list, tie it to another profile, add keywords or remove keywords, in one call. Removing runs before adding. Free.

- Scope: `write`
- REST: `POST /api/account/v1/keyword-lists/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | List id from list_keyword_lists. |
| `name` | string | no |  |
| `profile_id` | string | no | Profile id from list_profiles to tie the list to. Omit to keep the current one. |
| `add` | string \| object[] | no |  |
| `remove` | string[] | no | Keywords to take out, matched ignoring case and accents. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `profileId` | string \| null | Profile the list belongs to. null for a list of the whole account. |
| `country` | string \| null | Country its searches are measured in. null for the city of the profile. |
| `keywordCount` | number |  |
| `withVolume` | number | Keywords with a known monthly search volume. |
| `createdAt` | string | ISO 8601 date and time, UTC. |
| `updatedAt` | string | ISO 8601 date and time, UTC. |
| `keywords` | object[] |  |
| `keywords[].keyword` | string |  |
| `keywords[].monthlySearches` | number \| null | null when unknown; 0 when Google Ads showed too few searches. |
| `keywords[].cpc` | number \| null |  |
| `clusters` | object[] | Free grouping by shared words, the city and near me. Always up to date. |
| `clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `clusters[].keywords` | string[] |  |
| `clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `aiClusters` | object \| null | Groups from cluster_keyword_list with method ai. null until it runs, and again after the keywords change. |
| `aiClusters.clusters` | object[] |  |
| `aiClusters.clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `aiClusters.clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `aiClusters.clusters[].keywords` | string[] |  |
| `aiClusters.clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `aiClusters.language` | string |  |
| `aiClusters.builtAt` | string | ISO 8601 date and time, UTC. |
| `appUrl` | string | The list in the app, for a signed-in member. |
| `added` | number |  |
| `skipped` | number | Keywords left out because the list reached its limit. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/keyword-lists/ID"
```

### `delete_keyword_list`

Delete a keyword list and its keywords. It cannot be undone.

- Scope: `write`
- REST: `POST /api/account/v1/keyword-lists/{id}/delete`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | List id from list_keyword_lists. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `deleted` | boolean |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/keyword-lists/ID/delete"
```

### `cluster_keyword_list`

Group a keyword list into search-intent clusters. method free (default) groups by shared words, the city and near me, the same way every time, at no cost. method ai has the AI name the groups and costs 1 credit per 100 keywords (reviewDraft in get_credits); These are regular prices; a launch discount may lower them, and get_credits has the price in force. The AI groups are kept until the keywords change, so asking again in the same language is free; a failed call is refunded.

- Scope: `run`
- REST: `POST /api/account/v1/keyword-lists/{id}/clusters`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | List id from list_keyword_lists. |
| `method` | free \| ai | no |  Default "free". |
| `language` | en \| pt-BR \| es | no | Language of the AI group names. Default "en". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `method` | free \| ai |  |
| `clusters` | object[] |  |
| `clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `clusters[].keywords` | string[] |  |
| `clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `creditsCharged` | number |  |
| `csv` | string | The list as CSV: keyword, volume, CPC, group and intent. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/keyword-lists/ID/clusters"
```

### `add_keyword_list_volume`

Read the monthly Google Ads search volume and CPC of every keyword in a list (up to 500) and store them on the list, in the list's country when it has one, otherwise in the city of its profile or, when Google Ads lacks that city, its country. One read costs 18 credits (keywordVolume in get_credits); These are regular prices; a launch discount may lower them, and get_credits has the price in force. A failed read is refunded.

- Scope: `run`
- REST: `POST /api/account/v1/keyword-lists/{id}/volume`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | List id from list_keyword_lists. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `name` | string |  |
| `profileId` | string \| null | Profile the list belongs to. null for a list of the whole account. |
| `country` | string \| null | Country its searches are measured in. null for the city of the profile. |
| `keywordCount` | number |  |
| `withVolume` | number | Keywords with a known monthly search volume. |
| `createdAt` | string | ISO 8601 date and time, UTC. |
| `updatedAt` | string | ISO 8601 date and time, UTC. |
| `keywords` | object[] |  |
| `keywords[].keyword` | string |  |
| `keywords[].monthlySearches` | number \| null | null when unknown; 0 when Google Ads showed too few searches. |
| `keywords[].cpc` | number \| null |  |
| `clusters` | object[] | Free grouping by shared words, the city and near me. Always up to date. |
| `clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `clusters[].keywords` | string[] |  |
| `clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `aiClusters` | object \| null | Groups from cluster_keyword_list with method ai. null until it runs, and again after the keywords change. |
| `aiClusters.clusters` | object[] |  |
| `aiClusters.clusters[].name` | string | Shared head term of the group, or the AI's name for it. Empty for keywords with only modifiers such as near me. |
| `aiClusters.clusters[].intent` | urgent \| price \| best \| info \| local \| general | urgent (24 hours, open now), price, best, info (questions), local (city, near me) or general. |
| `aiClusters.clusters[].keywords` | string[] |  |
| `aiClusters.clusters[].monthlySearches` | number | Sum of the known monthly searches of the group. |
| `aiClusters.language` | string |  |
| `aiClusters.builtAt` | string | ISO 8601 date and time, UTC. |
| `appUrl` | string | The list in the app, for a signed-in member. |
| `volumeLevel` | city \| country |  |
| `creditsCharged` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/keyword-lists/ID/volume"
```

### `get_present_link`

Link to the full-screen Present mode for a sales call and the slides it shows: the business against its top competitors, health score and top issues, latest rank grid, reviews with the five-star reviews needed to catch up, top 5 actions and, when a proposal exists, its offer. Built from a pre-analysis, a proposal or a profile (the default). The link opens in the app for a signed-in member; arrow keys or a clicker move the slides. Free.

- Scope: `read`
- REST: `GET /api/account/v1/present-link`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `pre_analysis_id` | string | no | preAnalysisId from run_pre_analysis. Takes the place of profile_id. |
| `proposal_id` | string | no | Proposal id from list_proposals. Takes the place of profile_id. |
| `language` | en \| pt-BR \| es | no | Language of the slides when no proposal sets one. Default "en". |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `url` | string |  |
| `source` | profile \| pre_analysis \| proposal |  |
| `language` | en \| pt-BR \| es |  |
| `businessName` | string |  |
| `slides` | (cover \| rivals \| health \| grid \| reviews \| actions \| offer)[] | Slides in order. A slide without data is left out. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/present-link"
```

### `mark_reviews_seen`

Mark new and changed reviews as seen, so list_reviews with changed=true stops returning them. Send ids to mark only those; omit them for every review. Free.

- Scope: `write`
- REST: `POST /api/account/v1/reviews/seen`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `ids` | string[] | no | Review ids from list_reviews. Omit for every review. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `marked` | number | Reviews that were new or changed and are now seen. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/reviews/seen"
```

### `upload_post_photo`

Upload a photo for a Google post and get the https address to pass to publish_google_post as image_url. JPEG, PNG or WebP, at least 250 pixels on a side; it is turned into a JPEG of at most 2048 pixels. Free. Nothing is sent to Google.

- Scope: `write`
- REST: `POST /api/account/v1/google-posts/photos`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `photo_base64` | string | yes | The photo as base64, at most 5.5 MB before encoding. A data: URL prefix is accepted. |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `url` | string | Public https address of the photo. |
| `width` | number |  |
| `height` | number |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"photo_base64":"example"}' "https://openmapseo.com/api/account/v1/google-posts/photos"
```

### `get_report_schedule`

The monthly report schedule of a profile: on or off, the day of the month, the recipients and the language.

- Scope: `read`
- REST: `GET /api/account/v1/reports/schedule`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `schedule` | object \| null | null when the profile has no schedule yet. |
| `schedule.active` | boolean |  |
| `schedule.emails` | string[] | Addresses the report goes to each month. |
| `schedule.day` | number | Day of the month the report is emailed, 1 to 28. |
| `schedule.language` | pt-BR \| en \| es |  |
| `schedule.nextAt` | string | When the next email goes out, if active. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/reports/schedule"
```

### `save_report_schedule`

Turn the monthly report email of a profile on or off and set its day, recipients and language. Free. The report is built and emailed on that day each month while active.

- Scope: `write`
- REST: `POST /api/account/v1/reports/schedule`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `active` | boolean | yes |  |
| `emails` | string[] | no | Recipients. At least one when active is true. Default []. |
| `day` | integer | no | Day of the month, 1 to 28. Default 1. |
| `language` | pt-BR \| en \| es | no |  Default "en". |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profile` | object \| null | The profile the answer is about. null when the account has no profile. |
| `profile.id` | string |  |
| `profile.name` | string |  |
| `schedule` | object \| null | null when the profile has no schedule yet. |
| `schedule.active` | boolean |  |
| `schedule.emails` | string[] | Addresses the report goes to each month. |
| `schedule.day` | number | Day of the month the report is emailed, 1 to 28. |
| `schedule.language` | pt-BR \| en \| es |  |
| `schedule.nextAt` | string | When the next email goes out, if active. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"active":true}' "https://openmapseo.com/api/account/v1/reports/schedule"
```

### `send_report`

Email one report now to the recipients of its profile's report schedule. Free. Up to 30 report emails per hour.

- Scope: `write`
- REST: `POST /api/account/v1/reports/{id}/send`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Report id from list_reports. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `sentTo` | string[] |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/reports/ID/send"
```

### `build_all_reports`

Build last month's client report for every profile of the account at once, from the data already stored. Free. Each profile uses the language of its report schedule, or language when it has none. Nothing is emailed.

- Scope: `write`
- REST: `POST /api/account/v1/reports/all`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `language` | pt-BR \| en \| es | no | Language for profiles without a report schedule. Default "en". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `built` | number |  |
| `reports` | object[] |  |
| `reports[].id` | string |  |
| `reports[].profileId` | string |  |
| `reports[].period` | string | Month of the report, YYYY-MM. |
| `reports[].language` | string |  |
| `reports[].builtAt` | string \| null | ISO 8601 date and time, UTC. |
| `reports[].sentAt` | string \| null | ISO 8601 date and time, UTC. |
| `reports[].sentTo` | string \| null | Addresses the report was emailed to. |
| `reports[].openedAt` | string \| null | ISO 8601 date and time, UTC. |
| `reports[].opens` | number |  |
| `reports[].passwordProtected` | boolean | true when the page and the PDF ask for a password. |
| `reports[].pageUrl` | string | Public page a client opens without signing in. |
| `reports[].pdfUrl` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/reports/all"
```

### `check_alerts`

Read the Google businesses of the account now and raise alerts for what changed since the last check. Free; emails cost alertEmail credits per address. Owner or manager key only. Once every two minutes.

- Scope: `write`
- REST: `POST /api/account/v1/alerts/check`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profiles` | number | Profiles linked to Google. |
| `attempted` | number |  |
| `checked` | number |  |
| `newAlerts` | number |  |
| `sentBy` | string[] | Channels the new alerts went out on. |
| `errors` | string[] |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/alerts/check"
```

### `send_test_alert`

Send a test alert to the first alert address, for alertEmail credits. Owner or manager key only. Once every two minutes.

- Scope: `write`
- REST: `POST /api/account/v1/alerts/test`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `sentBy` | string[] | Channels the test went out on. Empty when no channel is on. |
| `errors` | string[] |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/alerts/test"
```

### `test_connection`

Check a Google Business access or refresh token before connecting it, and say which Google account it belongs to. Nothing is stored. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/connections/test`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `token` | string | yes | Access or refresh token. |
| `client_id` | string | no | OAuth client id, needed with a refresh token of your own app. |
| `client_secret` | string | no |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `ok` | boolean |  |
| `message` | string |  |
| `account` | string \| null |  |
| `expiresAt` | string \| null | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"token":"example"}' "https://openmapseo.com/api/account/v1/connections/test"
```

### `disconnect_google`

Remove the Google Business connection of the account and the list of its businesses. Profiles linked to Google stop being active. Owner or manager key only. Connecting again needs a person in the app, so confirm must be true.

- Scope: `write`
- REST: `POST /api/account/v1/connections/google/disconnect`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `confirm` | true | yes | Must be true. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `disconnected` | boolean |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"confirm":true}' "https://openmapseo.com/api/account/v1/connections/google/disconnect"
```

### `list_api_keys`

The active API keys of the account: id, name, visible prefix, scopes, when each was created and last used. Never returns a key. Owner or manager key only.

- Scope: `read`
- REST: `GET /api/account/v1/keys`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `keys` | object[] |  |
| `keys[].id` | string |  |
| `keys[].name` | string |  |
| `keys[].prefix` | string | First characters of the key. |
| `keys[].scopes` | (read \| write \| run \| billing)[] |  |
| `keys[].createdAt` | string | ISO 8601 date and time, UTC. |
| `keys[].lastUsedAt` | string \| null | ISO 8601 date and time, UTC. |
| `keys[].current` | boolean | true for the key making this call. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/keys"
```

### `revoke_api_key`

Revoke an API key by id. A key may always revoke itself; revoking another key needs an owner or manager key. The revoked key stops working at once.

- Scope: `write`
- REST: `POST /api/account/v1/keys/{id}/revoke`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Key id from list_api_keys. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `revoked` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/keys/ID/revoke"
```

### `list_google_businesses`

The businesses of the connected Google account, and which of them are in use as profiles of this account. Owner or manager key only.

- Scope: `read`
- REST: `GET /api/account/v1/connections/google/businesses`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `listedAt` | string \| null | When the list was last read from Google. |
| `inUse` | number |  |
| `businesses` | object[] |  |
| `businesses[].id` | string | Pass it to save_google_businesses. |
| `businesses[].title` | string |  |
| `businesses[].address` | string \| null |  |
| `businesses[].city` | string \| null |  |
| `businesses[].category` | string \| null |  |
| `businesses[].googleAccount` | string | Name of the Google account or location group. |
| `businesses[].verified` | boolean \| null |  |
| `businesses[].closed` | boolean |  |
| `businesses[].inUse` | boolean | true when the business is a profile of this account. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/connections/google/businesses"
```

### `save_google_businesses`

Choose which Google businesses are in use. Send every id that should be in use; the others stop being active profiles. Free. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/connections/google/businesses`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `ids` | string[] | yes | Ids from list_google_businesses. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `listedAt` | string \| null | When the list was last read from Google. |
| `inUse` | number |  |
| `businesses` | object[] |  |
| `businesses[].id` | string | Pass it to save_google_businesses. |
| `businesses[].title` | string |  |
| `businesses[].address` | string \| null |  |
| `businesses[].city` | string \| null |  |
| `businesses[].category` | string \| null |  |
| `businesses[].googleAccount` | string | Name of the Google account or location group. |
| `businesses[].verified` | boolean \| null |  |
| `businesses[].closed` | boolean |  |
| `businesses[].inUse` | boolean | true when the business is a profile of this account. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"ids":["example"]}' "https://openmapseo.com/api/account/v1/connections/google/businesses"
```

### `refresh_google_businesses`

Read the business list from the connected Google account again. Free. Owner or manager key only. Once every 90 seconds.

- Scope: `write`
- REST: `POST /api/account/v1/connections/google/businesses/refresh`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `listedAt` | string \| null | When the list was last read from Google. |
| `inUse` | number |  |
| `businesses` | object[] |  |
| `businesses[].id` | string | Pass it to save_google_businesses. |
| `businesses[].title` | string |  |
| `businesses[].address` | string \| null |  |
| `businesses[].city` | string \| null |  |
| `businesses[].category` | string \| null |  |
| `businesses[].googleAccount` | string | Name of the Google account or location group. |
| `businesses[].verified` | boolean \| null |  |
| `businesses[].closed` | boolean |  |
| `businesses[].inUse` | boolean | true when the business is a profile of this account. |
| `withError` | number | Google accounts whose businesses could not be read. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/connections/google/businesses/refresh"
```

### `invite_team_member`

Invite a person to the account by email with a role. The invite link is emailed when the server can send email, and returned here either way. It works for 7 days. Owner key only.

- Scope: `write`
- REST: `POST /api/account/v1/team/invites`
- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `email` | string | yes |  |
| `role` | owner \| manager \| analyst \| viewer | yes | owner and manager see every profile; analyst and viewer only the profiles in profile_ids. Only owners manage the team. |
| `profile_ids` | string[] | no | Profiles an analyst or viewer may see. Ignored for owner and manager. Default []. |
| `language` | en \| pt-BR \| es | no | Language of the invite email. Default "en". |
| `idempotency_key` | string | no | Send the same value to retry a call without paying twice. 8 to 64 letters, digits, _ or -. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `email` | string |  |
| `role` | owner \| manager \| analyst \| viewer |  |
| `link` | string | Invite link for the person to open. |
| `emailed` | boolean |  |
| `expiresAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"email":"example","role":"owner"}' "https://openmapseo.com/api/account/v1/team/invites"
```

### `revoke_team_invite`

Cancel an invite that was not accepted yet. Owner key only.

- Scope: `write`
- REST: `POST /api/account/v1/team/invites/{id}/revoke`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Invite id from list_team_members. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `revoked` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/team/invites/ID/revoke"
```

### `update_team_member`

Change the role of a team member and, for analyst and viewer, the profiles they see. The account always keeps one owner, and a key cannot change the person who created it. Owner key only.

- Scope: `write`
- REST: `POST /api/account/v1/team/members/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Member id from list_team_members. |
| `role` | owner \| manager \| analyst \| viewer | yes | owner and manager see every profile; analyst and viewer only the profiles in profile_ids. Only owners manage the team. |
| `profile_ids` | string[] | no | Profiles an analyst or viewer may see. Ignored for owner and manager. Default []. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `role` | owner \| manager \| analyst \| viewer |  |
| `profileIds` | string[] |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"role":"owner"}' "https://openmapseo.com/api/account/v1/team/members/ID"
```

### `remove_team_member`

Remove a person from the account. The account always keeps one owner, and a key cannot remove the person who created it. Owner key only.

- Scope: `write`
- REST: `POST /api/account/v1/team/members/{id}/remove`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Member id from list_team_members. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `removed` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/team/members/ID/remove"
```

### `save_brand`

Change the brand used on client reports: name, logo, colour, contact details and footer. Only the fields sent change. Free. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/brand`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | string | no |  |
| `color` | string | no | Hex colour, for example #1F6FEB. |
| `site` | string | no | Send an empty string to clear it. |
| `email` | string | no | Send an empty string to clear it. |
| `phone` | string | no | Send an empty string to clear it. |
| `footer` | string | no | Send an empty string to clear it. |
| `hide_open_map_seo` | boolean | no | true to leave the Open Map SEO mention out of reports. |
| `logo_base64` | string | no | Logo image (JPEG, PNG, WebP or GIF) as base64, at most 5 MB before encoding. A data: URL prefix is accepted. |
| `logo_url` | string | no | https address of a logo that reports link to. Use logo_base64 to store the image on this server. |
| `remove_logo` | boolean | no |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string |  |
| `logoUrl` | string \| null |  |
| `color` | string |  |
| `site` | string \| null |  |
| `email` | string \| null |  |
| `phone` | string \| null |  |
| `footer` | string |  |
| `showsOpenMapSeo` | boolean |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/brand"
```

### `get_profile_brand`

Brand of one business: logo, colours, and the style and reference photos for AI post images. Read only.

- Scope: `read`
- REST: `GET /api/account/v1/profile-brand`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profileId` | string |  |
| `name` | string |  |
| `logoUrl` | string \| null |  |
| `color` | string \| null | Main hex colour. |
| `accent` | string \| null | Second hex colour. |
| `imageStyle` | string \| null | What AI post images should look like. |
| `referencePhotos` | string[] | Photos AI post images take their look from. |
| `usedOnReports` | boolean | true when the monthly report of this profile shows this logo and colour in place of the agency's. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/profile-brand"
```

### `save_profile_brand`

Change the brand of one business. Only the fields sent change. use_on_reports puts this logo and colour on its next monthly reports in place of the agency's. Free. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/profile-brand`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `profile_id` | string | no | Profile id from list_profiles. Omit for the account's main profile. |
| `color` | string | no | Main hex colour. An empty string clears it. |
| `accent` | string | no | Second hex colour. An empty string clears it. |
| `image_style` | string | no | What AI post images should look like. An empty string clears it. |
| `use_on_reports` | boolean | no |  |
| `logo_base64` | string | no | Logo image (JPEG, PNG, WebP or GIF) as base64, at most 5 MB before encoding. A data: URL prefix is accepted. |
| `remove_logo` | boolean | no |  |
| `add_reference_base64` | string | no | Reference photo to add, up to 3 as base64, at most 5 MB before encoding. A data: URL prefix is accepted. |
| `remove_reference` | string | no | Address from referencePhotos. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `profileId` | string |  |
| `name` | string |  |
| `logoUrl` | string \| null |  |
| `color` | string \| null | Main hex colour. |
| `accent` | string \| null | Second hex colour. |
| `imageStyle` | string \| null | What AI post images should look like. |
| `referencePhotos` | string[] | Photos AI post images take their look from. |
| `usedOnReports` | boolean | true when the monthly report of this profile shows this logo and colour in place of the agency's. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/profile-brand"
```

### `list_webhooks`

The destinations that receive this account's alerts: webhooks (signed JSON), Slack and Discord channels. Free.

- Scope: `read`
- REST: `GET /api/account/v1/webhooks`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `webhooks` | object[] |  |
| `webhooks[].id` | string |  |
| `webhooks[].kind` | webhook \| slack \| discord | webhook gets signed JSON; slack and discord get a formatted chat message. |
| `webhooks[].name` | string |  |
| `webhooks[].urlHint` | string | The address without its query string; chat addresses keep only the host and the last characters. |
| `webhooks[].events` | (review.new \| rank.changed \| profile.changed \| run.finished \| balance.low \| post.failed)[] |  |
| `webhooks[].active` | boolean |  |
| `webhooks[].createdAt` | string | ISO 8601 date and time, UTC. |
| `events` | (review.new \| rank.changed \| profile.changed \| run.finished \| balance.low \| post.failed)[] | Every event a destination can take. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/webhooks"
```

### `create_webhook`

Add a destination for the account's alerts, up to 10. A webhook gets a POST with JSON {id, event, createdAt, data} and the header X-OpenMapSEO-Signature: t=<unix time>,v1=<hex HMAC-SHA256 of "<time>.<raw body>" with the secret>. The secret is returned only here. Slack and Discord take their incoming-webhook address and get a formatted message. Failed deliveries are retried after 1, 5 and 30 minutes, 2 and 12 hours. Private, loopback and link-local addresses are refused, also after the DNS lookup. Free.

- Scope: `write`
- REST: `POST /api/account/v1/webhooks`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `kind` | webhook \| slack \| discord | no |  Default "webhook". |
| `url` | string | yes | https address. For slack, https://hooks.slack.com/services/...; for discord, https://discord.com/api/webhooks/... |
| `name` | string | no |  |
| `events` | review.new \| rank.changed \| profile.changed \| run.finished \| balance.low \| post.failed[] | no | Events to send. Omit for all. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `kind` | webhook \| slack \| discord | webhook gets signed JSON; slack and discord get a formatted chat message. |
| `name` | string |  |
| `urlHint` | string | The address without its query string; chat addresses keep only the host and the last characters. |
| `events` | (review.new \| rank.changed \| profile.changed \| run.finished \| balance.low \| post.failed)[] |  |
| `active` | boolean |  |
| `createdAt` | string | ISO 8601 date and time, UTC. |
| `secret` | string \| null | Signing secret of a webhook, shown only once. null for slack and discord. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"url":"example"}' "https://openmapseo.com/api/account/v1/webhooks"
```

### `update_webhook`

Turn a destination on or off, rename it or change its events. Only the fields sent change. Free.

- Scope: `write`
- REST: `POST /api/account/v1/webhooks/{id}`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Destination id from list_webhooks. |
| `active` | boolean | no |  |
| `name` | string | no |  |
| `events` | review.new \| rank.changed \| profile.changed \| run.finished \| balance.low \| post.failed[] | no |  |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `kind` | webhook \| slack \| discord | webhook gets signed JSON; slack and discord get a formatted chat message. |
| `name` | string |  |
| `urlHint` | string | The address without its query string; chat addresses keep only the host and the last characters. |
| `events` | (review.new \| rank.changed \| profile.changed \| run.finished \| balance.low \| post.failed)[] |  |
| `active` | boolean |  |
| `createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/webhooks/ID"
```

### `delete_webhook`

Delete a destination and its delivery log. Free.

- Scope: `write`
- REST: `POST /api/account/v1/webhooks/{id}/delete`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Destination id from list_webhooks. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `deleted` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/webhooks/ID/delete"
```

### `rotate_webhook_secret`

Make a new signing secret for a webhook. The old one stops working at once. The new secret is returned only here. Free.

- Scope: `write`
- REST: `POST /api/account/v1/webhooks/{id}/secret`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Destination id from list_webhooks. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `secret` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/webhooks/ID/secret"
```

### `test_webhook`

Send a test event to a destination now and return the delivery, with the answer the destination gave. A failed test is not retried. At most 10 tests per destination an hour. Free.

- Scope: `write`
- REST: `POST /api/account/v1/webhooks/{id}/test`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Destination id from list_webhooks. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | Same value as the X-OpenMapSEO-Delivery header and the id in the JSON body. |
| `event` | string | The event name, or test. |
| `status` | pending \| delivered \| failed | pending waits for a retry; failed gave up. |
| `attempts` | number |  |
| `responseCode` | number \| null | HTTP status the destination answered, null when it could not be reached. |
| `error` | string \| null |  |
| `nextAttemptAt` | string \| null | ISO 8601 date and time, UTC. |
| `deliveredAt` | string \| null | ISO 8601 date and time, UTC. |
| `createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/webhooks/ID/test"
```

### `list_webhook_deliveries`

The latest deliveries to a destination, newest first: event, status, tries and the answer. Free.

- Scope: `read`
- REST: `GET /api/account/v1/webhooks/{id}/deliveries`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Destination id from list_webhooks. |
| `limit` | integer | no |  Default 20. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `deliveries` | object[] |  |
| `deliveries[].id` | string | Same value as the X-OpenMapSEO-Delivery header and the id in the JSON body. |
| `deliveries[].event` | string | The event name, or test. |
| `deliveries[].status` | pending \| delivered \| failed | pending waits for a retry; failed gave up. |
| `deliveries[].attempts` | number |  |
| `deliveries[].responseCode` | number \| null | HTTP status the destination answered, null when it could not be reached. |
| `deliveries[].error` | string \| null |  |
| `deliveries[].nextAttemptAt` | string \| null | ISO 8601 date and time, UTC. |
| `deliveries[].deliveredAt` | string \| null | ISO 8601 date and time, UTC. |
| `deliveries[].createdAt` | string | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/webhooks/ID/deliveries"
```

### `get_my_profile`

The person who created this key, as in My account in the app: name, email, whether email alerts are on, and their role. Free.

- Scope: `read`
- REST: `GET /api/account/v1/me`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string |  |
| `email` | string |  |
| `emailNotifications` | boolean | true when this person gets alerts and notices by email. |
| `role` | owner \| manager \| analyst \| viewer |  |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/me"
```

### `update_my_profile`

Change the name or email alerts of the person who created this key, as in My account in the app. Send only the fields to change. Free. The email address and the password stay in the app.

- Scope: `write`
- REST: `POST /api/account/v1/me`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | string | no |  |
| `email_notifications` | boolean \| true \| false | no | true to get alerts and notices by email. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `name` | string |  |
| `email` | string |  |
| `emailNotifications` | boolean | true when this person gets alerts and notices by email. |
| `role` | owner \| manager \| analyst \| viewer |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/me"
```

### `list_connected_agents`

AI agents connected to the account by sign-in (OAuth), as in Connections in the app: name, hosts, access, who connected each one and when it was last used. Never returns a token. Owner or manager key only.

- Scope: `read`
- REST: `GET /api/account/v1/agents`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `agents` | object[] |  |
| `agents[].id` | string | Pass it to revoke_connected_agent. |
| `agents[].name` | string | Name the agent gave when it connected. |
| `agents[].hosts` | string[] | Hosts the agent's sign-in returns to. |
| `agents[].scopes` | (read \| write \| run \| billing)[] |  |
| `agents[].person` | string | Who connected it. |
| `agents[].mine` | boolean | true when the person who created this key connected it. |
| `agents[].connectedAt` | string | ISO 8601 date and time, UTC. |
| `agents[].lastUsedAt` | string \| null | ISO 8601 date and time, UTC. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/agents"
```

### `revoke_connected_agent`

Disconnect an AI agent from the account: its access and refresh tokens stop working at once and it must ask for access again. Owner or manager key; a manager may disconnect only the agents they connected. confirm must be true.

- Scope: `write`
- REST: `POST /api/account/v1/agents/{id}/revoke`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `id` | string | yes | Agent id from list_connected_agents. |
| `confirm` | true | yes | Must be true. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string |  |
| `revoked` | true |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"confirm":true}' "https://openmapseo.com/api/account/v1/agents/ID/revoke"
```

### `connect_google_with_token`

Connect Google Business with an access or refresh token instead of the Google sign-in link, as the manual option under Connections in the app. The token is checked first; one that does not work changes nothing. A working one replaces the current Google connection, so confirm must be true. Call test_connection first to see which Google account it belongs to. Owner or manager key only.

- Scope: `write`
- REST: `POST /api/account/v1/connections/google/token`

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `token` | string | yes | Access or refresh token. |
| `client_id` | string | no | OAuth client id, needed with a refresh token of your own app. |
| `client_secret` | string | no |  |
| `confirm` | true | yes | Must be true. A working token replaces the current Google connection. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `connected` | boolean |  |
| `message` | string |  |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{"token":"example","confirm":true}' "https://openmapseo.com/api/account/v1/connections/google/token"
```

### `get_billing_portal_link`

A Stripe link where a person changes the card, sees invoices or cancels the monthly plan, the same page as Manage subscription in the app. Show it to the person; it works for a short time. Free. Owner or manager key only.

- Scope: `billing`
- REST: `POST /api/account/v1/subscription/portal`

Input:

No input.

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `url` | string | Stripe page for the person to open. |

```bash
curl -X POST -H "Authorization: Bearer $OMS_KEY" -H "Content-Type: application/json" -d '{}' "https://openmapseo.com/api/account/v1/subscription/portal"
```

### `export_credit_movements_csv`

The credit history as CSV, the same file the app downloads under Credits: date, type, what it was for, profile, credits, balance after and the type code (spend, refund, top_up, adjustment, payment_reversal or other), which does not change with the language. Filter by type and month as in list_credit_movements. Owner or manager key only.

- Scope: `read`
- REST: `GET /api/account/v1/credit-movements/csv`
- CSV: REST answers the file itself as `text/csv`; MCP returns the CSV text as the tool text and `{ filename, csv }` in `structuredContent`.

Input:

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `type` | spend \| refund \| top_up \| adjustment \| payment_reversal \| other | no | Only movements of this type. |
| `month` | string | no | Only movements of this month, as YYYY-MM. |
| `time_zone` | string | no | IANA time zone of the dates and the month, such as America/Sao_Paulo. Defaults to UTC. |

Returns:

| Field | Type | Notes |
| --- | --- | --- |
| `filename` | string |  |
| `csv` | string | The CSV text. REST answers it as text/csv; MCP returns it as the tool text. |

```bash
curl -H "Authorization: Bearer $OMS_KEY" "https://openmapseo.com/api/account/v1/credit-movements/csv"
```
