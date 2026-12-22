---
name: openmapseo
description: Use when working on Google Business Profiles through the Open Map SEO MCP. Check prices, confirm, retry safely.
---

# Open Map SEO

Open Map SEO tracks and edits Google Business Profiles: rank grids, health checks, reviews and reply drafts, posts, reports and alerts. You reach every function through one MCP server.

## Connect

- MCP server: `{{ORIGIN}}/api/account/mcp` (streamable HTTP, JSON-RPC over POST).
- Sign in: a client that supports MCP OAuth opens Open Map SEO in the browser and the person approves you. No key is needed.
- Or a key: the person creates one in Connections, under API and MCP. It starts with `oms_` and goes in `Authorization: Bearer <key>`. Read it from an environment variable such as `OMS_KEY`; never write it into files or chat.
- The same tools answer over REST at `{{ORIGIN}}/api/account/v1`.

Start every session with `get_account`. It names the key's scopes, says whether the account is locked until its first purchase, and lists the tools you can call now. `tools/list` only shows the tools the scopes allow.

## Rules

1. Show the price before you spend. Tools that need the `run` scope spend credits or change what the public sees on Google. Call `get_credits` for the balance and the price in force (`prices`, with `discount` when one runs), tell the person what the call will cost, and wait for a yes. Costs written in tool descriptions are regular prices.
2. Cap bulk spending. `draft_review_replies_bulk` and `run_review_themes` take `max_credits`; set it to the amount the person agreed to.
3. Preview, then confirm. `update_profile_fields` and `write_business_description` take `dry_run: true` to compare with Google first. Tools that publish on Google require `confirm: true`: `publish_google_post`, `approve_review_replies_bulk`, `save_google_listing`, `send_google_services`. Send `confirm: true` only after the person has seen the exact text. `set_review_auto_reply` publishes later replies with no approval, so tell the person that and the price before you turn it on.
4. Retry without paying twice. Send `idempotency_key` (8 to 64 letters, digits, `_` or `-`) on every paid or creating call, and reuse the same value when you retry. A repeated key answers `repeated: true` and charges nothing. `409 in_progress` means the first call is still running.
5. Branch on error codes. A failed call returns `isError` with `code: message`; `_meta.error` has `code`, `status` and `message`. On `402 insufficient_credits` stop and tell the person. On `429` wait `retryAfterSeconds`. On `409 other_business` call `set_main_profile` first.
6. Pick the profile. Tools use the main profile unless you send `profile_id`. `list_profiles` has the ids.

## Recipes

### Weekly client report

1. `list_profiles`, then for each client profile: `get_overview`, `list_grids`, `get_health` and `list_reviews` with `all_profiles: true` and `since` set to 7 days ago.
2. Write a short summary: rank changes (ARP, ATRP, SoLV), new reviews and the health score.
3. For the monthly page, `build_report` (free) returns `pageUrl` and `pdfUrl`; `send_report` emails it to the recipients of the profile's report schedule.

### Review reply loop

1. `sync_reviews` with `all_profiles: true` (free, `write` scope).
2. `list_reviews` with `all_profiles: true` and `replied: false`.
3. Quote the price (`reviewDraft` in `get_credits`), then `draft_review_replies_bulk` with `ids` or `unreplied_min_stars`, plus `max_credits` and `idempotency_key`.
4. Show each draft to the person. Change the text they ask for.
5. `approve_review_replies_bulk` with `items` and `confirm: true` publishes on Google. A reply goes out once; already replied reviews are skipped.

### Automatic review replies

1. `get_review_auto_reply` shows each profile as `off`, `on` or `paused` with the reason, `creditsPerReply` and `repliesWithinHours`.
2. Tell the person the price per reply, that every new review of 3 stars or more gets an answer, that reviews of 1 or 2 stars wait for a person, and that nobody approves a reply first. Wait for a yes.
3. `set_review_auto_reply` with `profile_id`, `status: "on"` and `confirm: true`. `status: "off"` stops every reply not sent yet.
4. `list_reviews` with `all_profiles: true` has `automaticReply` on each review: the text and time sent, or the reason it was left for a person.

### Rank grid campaign

1. `find_grid_center` (free) shows where the grid centres; send `address` to move it, within 50 km of the business. A radius in km sets the grid: `size` = 2 x radius / `spacing_km` + 1, up to 15 pins per side. A 7 km radius is `size` 15 with `spacing_km` 1, 225 pins.
2. For one reading, quote the price from `get_credits`: pins times `regularPrices.gridPoint`, divided by `priceUnits.gridPoint` and rounded up; then take the `discount` percent off that total, when one runs, and round up again. 225 pins are 75 credits, or 38 with 50% off. Wait for a yes, then `run_grid` and `get_grid`. For a schedule, `create_campaign` with `keywords`, `size`, `level`, `frequency` and `idempotency_key`. It answers `creditsPerRun` and `creditsPerMonth`: confirm those with the person.
3. `run_campaign_now` runs it outside the schedule. Each run lands in `list_grids`; read one with `get_grid`.
4. `pause_campaign`, `resume_campaign` and `update_campaign` manage it. `list_campaigns` shows the last run.

## Webhooks

`create_webhook` sends events (`review.new`, `rank.changed`, `profile.changed`, `run.finished`, `balance.low`, `post.failed`) to an https address, signed with HMAC-SHA256 in `X-OpenMapSEO-Signature`. `list_webhook_deliveries` has the log. Guide: {{ORIGIN}}/docs/automation
