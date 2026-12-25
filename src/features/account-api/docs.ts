import { z } from "zod";

import { CENTER_REACH_KM } from "@/features/grid/grid-center";

type DocumentedAction = { name: string; description: string; scope: string; method: "GET" | "POST"; path: string; input: z.ZodObject; output: z.ZodType; idempotency?: "native" | "replay"; format?: "csv" };

type JsonProperty = {
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  default?: unknown;
  description?: string;
  items?: JsonProperty;
  anyOf?: JsonProperty[];
  pattern?: string;
  properties?: Record<string, JsonProperty>;
  required?: string[];
  additionalProperties?: JsonProperty | boolean;
};

const BASE = "https://openmapseo.com/api/account/v1";

const SAMPLES: Record<string, unknown> = {
  keyword: "dentist near me",
  keywords: ["dentist near me"],
  searches: ["best dentist in Austin"],
  country: "US",
  city: "Austin",
  term: "dentist",
  domain: "example.com",
  service: "teeth whitening",
  day: "2027-01-15",
  month: "2027-01",
  title: "New opening hours",
  text: "We now open on Saturdays from 9am to 1pm.",
  name: "Teeth whitening",
  maps_link: "https://www.google.com/maps/place/Example/@30.26,-97.74,17z",
  place_id: "ChIJN1t_tDeuEmsRUsoyG83frY4",
  competitor_place_id: "ChIJN1t_tDeuEmsRUsoyG83frY4",
  plan_id: "omseo_sub_1250_monthly",
  amount_usd: 10,
  id: "ID",
};

function schemaOf(action: DocumentedAction): { properties: Record<string, JsonProperty>; required: string[] } {
  const schema = z.toJSONSchema(action.input, { io: "input" }) as { properties?: Record<string, JsonProperty>; required?: string[] };
  return { properties: schema.properties ?? {}, required: schema.required ?? [] };
}

function typeOf(property: JsonProperty): string {
  if (property.const !== undefined) return JSON.stringify(property.const);
  if (property.enum) return property.enum.map((value) => String(value)).join(" \\| ");
  if (property.anyOf) return [...new Set(property.anyOf.map(typeOf))].join(" \\| ");
  if (property.type === "array") return `${property.items ? typeOf(property.items) : "any"}[]`;
  return Array.isArray(property.type) ? property.type.join(" \\| ") : (property.type ?? "any");
}

function sample(name: string, property: JsonProperty): unknown {
  if (property.const !== undefined) return property.const;
  if (name in SAMPLES) return SAMPLES[name];
  if (property.enum) return property.enum[0];
  if (property.type === "array") return [property.items?.enum?.[0] ?? "example"];
  if (property.type === "number" || property.type === "integer") return 1;
  if (property.type === "boolean") return true;
  return "example";
}

function curl(action: DocumentedAction): string {
  const { properties, required } = schemaOf(action);
  const inPath = [...action.path.matchAll(/\{(\w+)\}/g)].map((match) => match[1]!);
  const path = action.path === "/" ? "" : action.path.replace(/\{(\w+)\}/g, (_, name: string) => String(SAMPLES[name] ?? name).toUpperCase());
  const needed = required.filter((name) => !inPath.includes(name));
  const header = '-H "Authorization: Bearer $OMS_KEY"';
  if (action.method === "GET") {
    const query = needed.map((name) => `${name}=${encodeURIComponent(String(sample(name, properties[name]!)))}`).join("&");
    return `curl ${header} "${BASE}${path}${query ? `?${query}` : ""}"`;
  }
  const body = JSON.stringify(Object.fromEntries(needed.map((name) => [name, sample(name, properties[name]!)])));
  return `curl -X POST ${header} -H "Content-Type: application/json" -d '${body}' "${BASE}${path}"`;
}

function inputTable(action: DocumentedAction): string {
  const { properties, required } = schemaOf(action);
  const names = Object.keys(properties);
  if (names.length === 0) return "No input.";
  const rows = names.map((name) => {
    const property = properties[name]!;
    const fallback = property.default === undefined ? "" : ` Default ${JSON.stringify(property.default)}.`;
    return `| \`${name}\` | ${typeOf(property)} | ${required.includes(name) ? "yes" : "no"} | ${(property.description ?? "").replace(/\|/g, "\\|")}${fallback} |`;
  });
  return ["| Field | Type | Required | Notes |", "| --- | --- | --- | --- |", ...rows].join("\n");
}

type OutputRow = { field: string; type: string; notes: string };

const cell = (text: string) => text.replace(/\|/g, "\\|");

function outputType(property: JsonProperty): string {
  if (property.const !== undefined) return JSON.stringify(property.const);
  if (property.enum) return property.enum.map((value) => String(value)).join(" \\| ");
  if (property.type === "array") return `${property.items ? itemType(property.items) : "any"}[]`;
  if (property.type === "object") return property.properties ? "object" : "map";
  if (property.anyOf) return [...new Set(property.anyOf.map(outputType))].join(" \\| ");
  return Array.isArray(property.type) ? property.type.join(" \\| ") : (property.type ?? "any");
}

function itemType(items: JsonProperty): string {
  const { schema, nullable } = withoutNull(items);
  const type = `${outputType(schema)}${nullable ? " \\| null" : ""}`;
  return type.includes("|") ? `(${type})` : type;
}

function withoutNull(property: JsonProperty): { schema: JsonProperty; nullable: boolean; variants: JsonProperty[] } {
  if (Array.isArray(property.type)) {
    const types = property.type.filter((type) => type !== "null");
    const schema = { ...property, type: types.length === 1 ? types[0]! : types };
    return { schema, nullable: types.length < property.type.length, variants: [schema] };
  }
  if (!property.anyOf) return { schema: property, nullable: false, variants: [property] };
  const flat = property.anyOf.flatMap((variant) => (variant.anyOf ? variant.anyOf : [variant]));
  const variants = flat.filter((variant) => variant.type !== "null");
  const nullable = variants.length < flat.length;
  const single = variants.length === 1 ? { ...variants[0]!, description: property.description ?? variants[0]!.description } : { ...property, anyOf: variants };
  return { schema: single, nullable, variants };
}

function outputRows(path: string, property: JsonProperty, required: boolean): OutputRow[] {
  const { schema, nullable, variants } = withoutNull(property);
  const notes = [required ? "" : "Optional.", schema.description ?? property.description ?? ""].filter(Boolean).join(" ");
  const row: OutputRow = { field: path, type: `${outputType(schema)}${nullable ? " \\| null" : ""}`, notes };
  const inside = variants.flatMap((variant) => {
    const target = variant.type === "array" && variant.items ? { prefix: `${path}[]`, schema: withoutNull(variant.items).schema } : { prefix: path, schema: variant };
    const children = Object.entries(target.schema.properties ?? {}).flatMap(([name, child]) => outputRows(`${target.prefix}.${name}`, child, (target.schema.required ?? []).includes(name)));
    if (variants.length < 2 || children.length === 0) return children;
    return children.map((child) => ({ ...child, notes: [`When ${variant.description ?? "this shape applies"}.`, child.notes].filter(Boolean).join(" ") }));
  });
  return [row, ...inside];
}

function outputTable(action: DocumentedAction): string {
  const schema = z.toJSONSchema(action.output, { io: "output" }) as JsonProperty;
  const rows = Object.entries(schema.properties ?? {}).flatMap(([name, property]) => outputRows(name, property, (schema.required ?? []).includes(name)));
  if (rows.length === 0) return "Returns an empty object.";
  const seen = new Set<string>();
  const unique = rows.filter((row) => {
    const key = `${row.field}|${row.type}|${row.notes}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return ["| Field | Type | Notes |", "| --- | --- | --- |", ...unique.map((row) => `| \`${row.field}\` | ${row.type} | ${cell(row.notes)} |`)].join("\n");
}

const CSV_NOTE = "- CSV: REST answers the file itself as `text/csv`; MCP returns the CSV text as the tool text and `{ filename, csv }` in `structuredContent`.";

const IDEMPOTENCY_NOTE = {
  native: "- Retry: a repeated `idempotency_key` charges nothing and answers with `repeated: true`.",
  replay: "- Retry: a repeated `idempotency_key` returns the first answer again and does nothing else.",
};

function section(action: DocumentedAction): string {
  return [
    `### \`${action.name}\``,
    "",
    action.description,
    "",
    `- Scope: \`${action.scope}\``,
    `- REST: \`${action.method} /api/account/v1${action.path === "/" ? "" : action.path}\``,
    ...(action.idempotency ? [IDEMPOTENCY_NOTE[action.idempotency]] : []),
    ...(action.format === "csv" ? [CSV_NOTE] : []),
    "",
    "Input:",
    "",
    inputTable(action),
    "",
    "Returns:",
    "",
    outputTable(action),
    "",
    "```bash",
    curl(action),
    "```",
  ].join("\n");
}

const INTRO = `# Account API and MCP

Every action of the signed-in app that a key can reach, over two transports that share one list:

- REST: \`https://openmapseo.com/api/account/v1\`. \`GET\` actions read their input from the query string, \`POST\` actions from a JSON body. Path fields such as \`{id}\` go in the address.
- MCP: \`https://openmapseo.com/api/account/mcp\`, JSON-RPC over HTTP \`POST\` with \`Accept: application/json, text/event-stream\`. Each action is a tool with the same name, the same input and the same answer. \`tools/list\` carries an \`inputSchema\` and an \`outputSchema\` for each tool, and \`tools/call\` returns the answer in \`structuredContent\` and as compact JSON text. To keep \`tools/list\` short, its \`inputSchema\` leaves out \`minLength\`, any \`maxLength\` under 500 and \`additionalProperties: false\`; the server still enforces them and answers \`400 invalid_params\`. \`tools/list\` lists only the tools the key's scopes allow and its person may use: a key without \`write\` sees no \`write\` tool, and the key of a manager sees no team tool. Calling a tool left out answers \`403 missing_scope\` or \`403 owner_only\`.

In a client that supports MCP Apps, a call to a grid, competitor, review or post tool also shows a card in the conversation. The tool names its card in \`_meta.ui.resourceUri\`, and \`resources/list\` and \`resources/read\` serve the cards as \`text/html;profile=mcp-app\`. A card shows only what the tool answered. Other clients ignore the field and get the same text and \`structuredContent\`.

Every key and every listed value in an answer is in English. The fields of each answer are in the Returns table of its action.

A field the action does not list is refused with \`400 invalid_params\` and the message names it, on REST and on MCP. A missing or invalid field answers \`400 invalid_params\` with one sentence that names the field and what it expects, the same on REST and on MCP, such as \`keyword is required and must be a string.\`, \`size must be at most 15.\` or \`level must be one of \"standard\", \"premium\" or \"ultra\".\` A \`POST\` action that needs no input accepts an empty body. A known route called with the wrong method answers \`405 method_not_allowed\` with an \`Allow\` header.

On a self-hosted install, use your own domain instead of \`openmapseo.com\`.

## Keys and scopes

Create a key in the app under **Connections → API and MCP**. It starts with \`oms_\`, is shown once, and reaches only its own account. Send it as \`Authorization: Bearer oms_...\`. Only an owner or a manager can create keys.

A key acts for the person who created it, inside the scopes it was given, and never does more than that person may do today. Every call checks it:

- When that person leaves the account, the keys they created are revoked and answer \`401 invalid_key\`.
- While that person is an analyst or a viewer, every action answers \`403 manager_only\`, and the MCP server answers HTTP 401. The key works again once they are an owner or a manager again.
- The key of a manager does not reach the team actions, which say *owner key only*. They answer \`403 owner_only\`.

An old key, or one that was not created in the app, can have no person on record. It keeps working inside its scopes until someone revokes it, even when people leave the team. The actions that need to know who asks, such as those that change the team, the clients or the connections, refuse it with \`403\` and \`owner_only\`, \`manager_only\` or \`no_person\`.

| Scope | What it allows |
| --- | --- |
| \`read\` | Read stored data and read live data from the connected Google account. Spends nothing and changes nothing. |
| \`write\` | Change what is stored in the account without spending credits and without changing anything on Google: drafts, approvals, the post calendar, products, services, reports, alert settings. Also the two free reads that fetch from outside: \`sync_reviews\` (reads from Google) and \`run_site_audit\` (reads the profile's website). Alert emails that the account has turned on are still charged, one price per address. |
| \`run\` | Anything that spends credits or changes what the public sees on Google, including schedules that spend credits later. |
| \`billing\` | Create a checkout link for a monthly plan or a pay-as-you-go amount, read the monthly plan and cancel it. |

\`get_account\` needs no scope and lists the actions that the key can reach. MCP \`tools/list\` lists the same actions.

## Profiles

An action that works on a profile takes an optional \`profile_id\`. Omit it for the account's main profile; \`list_profiles\` has the ids and marks the main one, and \`set_main_profile\` changes it, the same way as **Make main** in Locations. The business a person opens in the app is their own choice and changes nothing here. A \`profile_id\` that is not in the account answers \`404 no_profile\`.\n\nActions that read from or write to Google work on the one Google business the connection follows, which is the main profile when it is linked to Google. They take \`profile_id\` as a safety check: a profile that is not that business answers \`409 other_business\` instead of reaching another business; call \`set_main_profile\` first. The Google listing, services and performance actions are different: they go to the Google business linked to the profile, and a profile with no Google link answers \`409 no_google_link\`. The post calendar belongs to the account, and the product and service lists are those of the main profile, so those actions take no \`profile_id\`.\n\nReviews of every connected profile live in one list: \`sync_reviews\` and \`list_reviews\` with \`all_profiles\` fetch and read it, each review names its profile, and \`draft_review_replies_bulk\` and \`approve_review_replies_bulk\` draft and publish many replies at once, each to its own profile. \`schedule_post\` and \`publish_google_post\` take \`profile_ids\` to publish one post to several connected profiles.

## Buy credits from an agent

A new account opens after its first payment, a monthly plan or pay as you go, and an agent can do the whole purchase:

1. The owner creates a key on the activation page the app shows before the first purchase (or later under **Connections → API and MCP**) and gives it to the agent.
2. \`get_account\` answers \`locked: true\` and lists the next steps. Until the first purchase the key reaches only \`get_account\`, \`list_credit_packs\`, \`create_checkout\`, \`get_checkout\` and \`get_credits\`; every other action answers \`402 payment_required\`.
3. \`list_credit_packs\` has the monthly plans and the pay-as-you-go rule. \`create_checkout\` with a \`plan_id\` or an \`amount_usd\` returns the Stripe payment link, a QR code of it (\`qrSvg\`, and \`qrPngDataUrl\`, which MCP also sends as an image), the total with the processing fee and when the link expires.
4. A person opens the link or scans the QR code and pays. The agent never sees card details.
5. \`get_checkout\` with the \`sessionId\` answers \`open\`, \`paid\` or \`expired\`, the credits added and the balance. Send \`wait_seconds\` (up to 30) to wait for the payment instead of polling.
6. Once it is paid, the same key reaches every action its scopes allow. No new key is needed.
7. A monthly plan adds its credits on every paid month, and they add up. \`get_subscription\` has its status and the end of the paid month; \`cancel_subscription\` stops it at the end of that month, and credits already added stay. A person can also change the card or cancel in **Manage subscription** in the app.

## Paying once

Every action that spends credits or creates something accepts \`idempotency_key\` (8 to 64 letters, digits, \`_\` or \`-\`). Send the same value again to retry a call without paying or creating twice. Each action says which of the two forms it uses: actions that charge answer a repeated key with \`creditsCharged: 0\` and \`repeated: true\`; the others return the first answer again. A key that is still running answers \`409 in_progress\`, a call that failed leaves its key free for the retry, and a key is remembered for at least 30 days. Prices are in credits; \`get_credits\` has the balance and the full price list. When a read fails, its credits come back.

## Prices

The costs written in the action descriptions, here and in MCP \`tools/list\`, are regular prices. \`get_credits\` is the source of the price in force: \`prices\` has it, \`regularPrices\` has the regular price and \`discount\` the percent and the last day, or \`null\` when no discount runs. An action that charges says what it took in \`creditsCharged\`.

## Rank grid metrics

\`get_grid\`, \`list_grids\` and the \`lastRun\` of \`list_campaigns\` answer three named metrics next to \`nearbyAverage\` and \`top3Percent\`. \`depth\` is how many ranks each pin searched: 20 at the standard and premium levels, 100 at ultra.

| Field | Name | How it is counted |
| --- | --- | --- |
| \`arp\` | Average rank position | Average rank over the pins where the business ranks within \`depth\`. \`null\` when it ranks at no pin. |
| \`atrp\` | Average total rank position | Average rank over every pin, where a pin outside \`depth\` counts as \`depth\` + 1: 21 at standard and premium, 101 at ultra. |
| \`solv\` | Share of local voice | Share of the pins where the business is in the top 3, 0 to 100. |

Grids saved before these fields existed get them computed from their stored pins. \`run_grid\`, \`create_campaign\` and \`update_campaign\` take an optional \`center\` to lay the pins around another point within ${CENTER_REACH_KM} km of the business; \`get_grid\` and \`list_grids\` return it as \`gridCenter\`, and \`center\` stays the business.

## Webhooks, Slack and Discord

\`create_webhook\` adds a destination for the alerts the account already raises. Events: \`review.new\`, \`rank.changed\`, \`profile.changed\`, \`run.finished\` (a campaign run ended), \`balance.low\` and \`post.failed\`; \`test_webhook\` sends \`test\`. A \`webhook\` destination gets a \`POST\` with the JSON \`{ "id", "event", "createdAt", "data": { "title", "lines", "link", "profileId", "data" } }\` and these headers:

| Header | Meaning |
| --- | --- |
| \`X-OpenMapSEO-Event\` | The event name. |
| \`X-OpenMapSEO-Delivery\` | The delivery id, the same as \`id\` in the body. A retry keeps it, so use it to drop repeats. |
| \`X-OpenMapSEO-Signature\` | \`t=<unix time>,v1=<hex>\`, where \`v1\` is HMAC-SHA256 of \`<t>.<raw body>\` with the secret \`create_webhook\` returned. Compare it in constant time and refuse a \`t\` older than 5 minutes. |

Slack and Discord destinations take an incoming-webhook address and get a formatted message instead. A delivery that does not get a 2xx answer within 10 seconds is retried after 1, 5 and 30 minutes, 2 and 12 hours, then marked failed; \`list_webhook_deliveries\` has the log. Addresses must be https; an address whose host resolves to a private, loopback or link-local network is refused when it is saved and again before every delivery, and redirects are not followed.

## Client panels

A client groups locations of the account under one name. \`create_client\` with \`share: true\`, or \`create_client_link\`, makes a read-only page at \`/panel/<token>\`: a long random address that shows the locations of that client under the agency brand. The open location has its rank map with the share of points in the top 3, its Google contacts and views of the last 28 days, rating, health score and a link to its last monthly report. With more than one location, a list compares them all. It shows no prices and no edit buttons, is not indexed, and reads the data live each time it opens. \`revoke_client_link\` turns the address off for good; a new link gets a new address. Only an owner or a manager key may manage clients.

## Insights history and search term trends

Every daily figure that \`get_profile_insights\` reads from Google is stored, and a daily job reads the rest for each connected business, with one month of search terms per call. \`get_profile_insights\` takes 30 days or 3, 6, 12 and 18 months (\`days\` 90, 180, 365, 545) and fills the days Google no longer keeps from the stored history; \`history\` says where it starts. \`get_insights_history\` returns the stored months, and both return \`searchTermTrends\`: the terms that rose or fell most over the last 3 full months against the 3 before.

## Scheduled AI visibility checks

\`save_ai_visibility_schedule\` asks the same searches weekly or monthly for a profile, at the price of \`run_ai_overview\` per run, and answers \`creditsPerRun\` and \`creditsPerMonth\`. A run the balance does not cover is skipped and recorded as \`balance\`. Pause, resume, run now and delete work like campaigns; \`history\` lists each run with the share of answers that named the business and the change from the run before.

## Errors

REST answers with \`{ "error": { "code", "message" } }\` and an HTTP status. An MCP \`tools/call\` that fails answers with \`isError: true\`, a text block \`code: message\` and \`_meta.error: { "code", "status", "message" }\`, with the same code and status REST uses, so a client can branch on \`code\` on both. It carries no \`structuredContent\`, because MCP clients check \`structuredContent\` against the tool's output schema. Every \`429\` carries a \`Retry-After\` header in seconds on REST and \`retryAfterSeconds\` in \`_meta.error\` on MCP.

Every REST answer to a valid key, a success or an error, carries the rate-limit headers, so a client can slow down before it gets a \`429\`:

| Header | Meaning |
| --- | --- |
| \`X-RateLimit-Limit\` | Calls allowed per minute for this key: 60. |
| \`X-RateLimit-Remaining\` | Calls left in the current minute. |
| \`X-RateLimit-Reset\` | Seconds until the current minute ends and the count starts again. |

| Status | Code | Meaning |
| --- | --- | --- |
| 400 | \`invalid_params\`, \`invalid_json\` | The input is not valid, or it has a field the action does not accept. The message names the field. |
| 401 | \`invalid_key\` | The key is missing, wrong or revoked, or the person who created it left the account. |
| 402 | \`insufficient_credits\`, \`payment_required\` | Not enough credits; the message has the balance and the price. Or, on a server that sells credits, the account has not paid for the first time yet: until it does, every action answers \`payment_required\` except \`get_account\`, \`list_credit_packs\`, \`create_checkout\`, \`get_checkout\` and \`get_credits\`. |
| 403 | \`missing_scope\`, \`owner_only\`, \`manager_only\`, \`no_person\`, \`forbidden\`, \`google_forbidden\` | The key lacks the scope of the action, the person who created the key lacks the role or is not on record, or the account or the connected Google account may not do this. |
| 404 | \`not_found\`, \`no_profile\`, \`route_not_found\`, \`unknown_pack\`, \`unknown_competitor\`, \`no_subscription\` | The item, the profile or the route does not exist in this account. |
| 405 | \`method_not_allowed\` | The route exists with another method. The \`Allow\` header names it. |
| 409 | \`wrong_phase\`, \`duplicate\`, \`in_progress\`, \`confirmation_failed\`, \`already_charged\`, \`list_full\`, \`unreadable\`, \`nothing_changed\`, \`other_business\`, \`no_google_link\`, \`no_recipients\`, \`already_member\`, \`email_in_use\`, \`last_owner\`, \`own_user\`, \`already_subscribed\` | The step does not fit the current state. |
| 422 | \`no_website\`, \`no_city\`, \`no_location\`, \`no_category\`, \`no_place_id\`, \`no_name\`, \`no_results\`, \`site_not_allowed\`, \`profile_mismatch\`, \`not_editable\`, \`google_rejected\`, \`unreadable_image\`, \`failed\` | The profile lacks what the read needs, the read found nothing, or Google refused the content. |
| 429 | \`rate_limited\`, \`daily_limit\`, \`too_soon\`, \`google_rate_limited\` | 60 calls per minute per key (on MCP only \`tools/call\` counts); some actions have their own limit. Wait for \`Retry-After\`. |
| 500 | \`internal\` | Something failed on the server. |
| 502 | \`provider_failed\`, \`google_unavailable\`, \`ai_failed\`, \`site_unreachable\`, \`email_failed\` | An upstream service failed. No credit was spent. |
| 503 | \`not_configured\`, \`google_not_connected\`, \`google_api_off\`, \`billing_off\`, \`email_off\` | The server has no data provider for this read, Google Business Profile is not connected, the server does not sell credits, or it has no email provider. |
| 504 | \`provider_timeout\` | The data provider took too long. No credit was spent. |

Outside \`tools/call\`, MCP uses JSON-RPC errors: \`-32602\` for an unknown tool, \`-32002\` for an unknown resource, \`-32601\` for a method the server does not have, \`-32700\` with HTTP 400 for a body that is not JSON, and \`-32001\` with HTTP 401 for a key that is missing, wrong or no longer works.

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

\`\`\`bash
curl -X POST https://openmapseo.com/api/account/mcp \\
  -H "Authorization: Bearer $OMS_KEY" \\
  -H "Content-Type: application/json" \\
  -H "Accept: application/json, text/event-stream" \\
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_credits","arguments":{}}}'
\`\`\`
`;

export function renderAccountApiDocs(actions: readonly DocumentedAction[]): string {
  const index = ["| Action | Scope | Method | Path |", "| --- | --- | --- | --- |", ...actions.map((a) => `| [\`${a.name}\`](#${a.name}) | \`${a.scope}\` | ${a.method} | \`${a.path}\` |`)].join("\n");
  return `${INTRO}\n## Actions\n\n${actions.length} actions.\n\n${index}\n\n${actions.map(section).join("\n\n")}\n`;
}
