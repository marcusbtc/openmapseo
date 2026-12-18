import { createHash } from "node:crypto";

import { SIGNATURE_HEADER } from "@/features/webhooks/signature";

import { SIGNATURE_TOLERANCE_SECONDS } from "./snippets";

export const N8N_TEMPLATES = ["openmapseo-new-review-slack.json", "openmapseo-weekly-grids-sheets.json", "openmapseo-low-balance-email.json"] as const;
export type N8nTemplateFile = (typeof N8N_TEMPLATES)[number];

export const SECRET_PLACEHOLDER = "whsec_PASTE_YOUR_SIGNING_SECRET";
export const API_KEY_CREDENTIAL = { id: "openmapseo-api-key", name: "Open Map SEO API key" };

type Node = { id: string; name: string; type: string; typeVersion: number; position: [number, number]; parameters: Record<string, unknown>; credentials?: Record<string, { id: string; name: string }>; webhookId?: string };
type Link = { node: string; type: "main"; index: number };
export type N8nWorkflow = { name: string; nodes: Node[]; connections: Record<string, { main: Link[][] }>; pinData: Record<string, never>; settings: { executionOrder: "v1" }; active: false; meta: { templateCredsSetupCompleted: false } };

const WEBHOOK = "Open Map SEO webhook";
const HEADER = SIGNATURE_HEADER.toLowerCase();

function uuid(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function node(file: string, name: string, type: string, typeVersion: number, position: [number, number], parameters: Record<string, unknown>, extra: Partial<Node> = {}): Node {
  return { id: uuid(`${file}:${name}`), name, type: `n8n-nodes-base.${type}`, typeVersion, position, parameters, ...extra };
}

function chain(...names: string[]): Record<string, { main: Link[][] }> {
  const output: Record<string, { main: Link[][] }> = {};
  names.slice(0, -1).forEach((name, index) => {
    output[name] = { main: [[{ node: names[index + 1]!, type: "main", index: 0 }]] };
  });
  return output;
}

function workflow(name: string, nodes: Node[], connections: Record<string, { main: Link[][] }>): N8nWorkflow {
  return { name, nodes, connections, pinData: {}, settings: { executionOrder: "v1" }, active: false, meta: { templateCredsSetupCompleted: false } };
}

const signaturePart = (index: 0 | 1) => `$json.headers["${HEADER}"].split(",")[${index}].split("=")[1]`;

function condition(file: string, name: string, leftValue: string, rightValue: string | number, operator: { type: string; operation: string }) {
  return { id: uuid(`${file}:condition:${name}`), leftValue, rightValue, operator };
}

function verifiedEntry(file: string, path: string, event: string): Node[] {
  return [
    node(file, WEBHOOK, "webhook", 2, [0, 0], { httpMethod: "POST", path, responseMode: "onReceived", options: {} }, { webhookId: uuid(`${file}:webhook`) }),
    node(file, "Compute signature", "crypto", 1, [220, 0], {
      action: "hmac",
      type: "SHA256",
      value: `={{ ${signaturePart(0)} + "." + JSON.stringify($json.body) }}`,
      dataPropertyName: "expectedSignature",
      secret: SECRET_PLACEHOLDER,
      encoding: "hex",
    }),
    node(file, "Signed, fresh and the right event", "if", 2, [440, 0], {
      conditions: {
        options: { caseSensitive: true, leftValue: "", typeValidation: "loose" },
        conditions: [
          condition(file, "signature", `={{ ${signaturePart(1)} }}`, "={{ $json.expectedSignature }}", { type: "string", operation: "equals" }),
          condition(file, "fresh", `={{ Math.abs($now.toSeconds() - Number(${signaturePart(0)})) }}`, SIGNATURE_TOLERANCE_SECONDS, { type: "number", operation: "lte" }),
          condition(file, "event", "={{ $json.body.event }}", event, { type: "string", operation: "equals" }),
        ],
        combinator: "and",
      },
      options: {},
    }),
  ];
}

function apiRequest(file: string, name: string, position: [number, number], method: "GET" | "POST", url: string, body?: string): Node {
  const parameters: Record<string, unknown> = {
    method,
    url,
    authentication: "genericCredentialType",
    genericAuthType: "httpHeaderAuth",
    options: {},
  };
  if (body) Object.assign(parameters, { sendBody: true, specifyBody: "json", jsonBody: body });
  return node(file, name, "httpRequest", 4.2, position, parameters, { credentials: { httpHeaderAuth: API_KEY_CREDENTIAL } });
}

function newReviewSlack(api: string, origin: string): N8nWorkflow {
  const file = N8N_TEMPLATES[0];
  const entry = verifiedEntry(file, "openmapseo-new-review", "review.new");
  const nodes = [
    ...entry,
    apiRequest(file, "Newest review without a reply", [660, 0], "GET", `${api}/reviews?all_profiles=true&replied=false&phase=no_draft&limit=1`),
    node(file, "Review found", "if", 2, [880, 0], {
      conditions: {
        options: { caseSensitive: true, leftValue: "", typeValidation: "loose" },
        conditions: [condition(file, "found", "={{ $json.reviews.length }}", 0, { type: "number", operation: "gt" })],
        combinator: "and",
      },
      options: {},
    }),
    apiRequest(file, "Write AI reply draft", [1100, 0], "POST", `${api}/reviews/draft`, `={{ JSON.stringify({ id: $json.reviews[0].id, idempotency_key: "n8n-" + $("${WEBHOOK}").item.json.body.id }) }}`),
    node(
      file,
      "Post to Slack",
      "slack",
      2.2,
      [1320, 0],
      {
        select: "channel",
        channelId: { __rl: true, value: "#reviews", mode: "name" },
        text: `={{ $("${WEBHOOK}").item.json.body.data.title }}\n{{ $("Newest review without a reply").item.json.reviews[0].text }}\n\nDraft: {{ $json.draft }}\nApprove: ${origin}/app/reviews/queue`,
        otherOptions: {},
      },
      { credentials: { slackApi: { id: "slack-account", name: "Slack account" } } },
    ),
  ];
  const connections = chain(WEBHOOK, "Compute signature", "Signed, fresh and the right event", "Newest review without a reply", "Review found", "Write AI reply draft", "Post to Slack");
  connections["Signed, fresh and the right event"]!.main.push([]);
  connections["Review found"]!.main.push([]);
  return workflow("Open Map SEO: new review to Slack with an AI reply draft", nodes, connections);
}

const SHEET_COLUMNS = ["Read at", "Profile", "Keyword", "Level", "Size", "ARP", "ATRP", "SoLV", "Top 3 %", "Grid id"] as const;

function weeklyGridsSheets(api: string): N8nWorkflow {
  const file = N8N_TEMPLATES[1];
  const values: Record<(typeof SHEET_COLUMNS)[number], string> = {
    "Read at": "={{ $json.readAt }}",
    Profile: "={{ $json.profile ? $json.profile.name : '' }}",
    Keyword: "={{ $json.keyword }}",
    Level: "={{ $json.level }}",
    Size: "={{ $json.size }}",
    ARP: "={{ $json.arp }}",
    ATRP: "={{ $json.atrp }}",
    SoLV: "={{ $json.solv }}",
    "Top 3 %": "={{ $json.top3Percent }}",
    "Grid id": "={{ $json.id }}",
  };
  const nodes = [
    node(file, "Every Monday at 8", "scheduleTrigger", 1.2, [0, 0], { rule: { interval: [{ field: "weeks", weeksInterval: 1, triggerAtDay: [1], triggerAtHour: 8, triggerAtMinute: 0 }] } }),
    apiRequest(file, "Latest grids", [220, 0], "GET", `${api}/grids`),
    node(file, "One item per grid", "splitOut", 1, [440, 0], { fieldToSplitOut: "grids", include: "selectedOtherFields", fieldsToInclude: "profile", options: {} }),
    node(file, "Read in the last 7 days", "filter", 2, [660, 0], {
      conditions: {
        options: { caseSensitive: true, leftValue: "", typeValidation: "loose" },
        conditions: [condition(file, "week", "={{ $json.readAt }}", "={{ $now.minus({ days: 7 }).toISO() }}", { type: "dateTime", operation: "after" })],
        combinator: "and",
      },
      options: {},
    }),
    node(
      file,
      "Append to Google Sheets",
      "googleSheets",
      4.5,
      [880, 0],
      {
        operation: "append",
        documentId: { __rl: true, value: "PASTE_YOUR_SPREADSHEET_URL", mode: "url" },
        sheetName: { __rl: true, value: "Sheet1", mode: "name" },
        columns: {
          mappingMode: "defineBelow",
          value: values,
          matchingColumns: [],
          schema: SHEET_COLUMNS.map((column) => ({ id: column, displayName: column, required: false, defaultMatch: false, display: true, type: "string", canBeUsedToMatch: true })),
        },
        options: {},
      },
      { credentials: { googleSheetsOAuth2Api: { id: "google-sheets-account", name: "Google Sheets account" } } },
    ),
  ];
  return workflow("Open Map SEO: weekly rank grids to Google Sheets", nodes, chain("Every Monday at 8", "Latest grids", "One item per grid", "Read in the last 7 days", "Append to Google Sheets"));
}

function lowBalanceEmail(api: string, origin: string): N8nWorkflow {
  const file = N8N_TEMPLATES[2];
  const event = `$("${WEBHOOK}").item.json.body`;
  const nodes = [
    ...verifiedEntry(file, "openmapseo-low-balance", "balance.low"),
    apiRequest(file, "Current balance", [660, 0], "GET", `${api}/credits`),
    node(
      file,
      "Send email",
      "emailSend",
      2.1,
      [880, 0],
      {
        fromEmail: "alerts@example.com",
        toEmail: "you@example.com",
        subject: `={{ ${event}.data.title }}`,
        emailFormat: "text",
        text: `={{ ${event}.data.title }}\n\nBalance: {{ $json.balance }}\nNeeded: {{ ${event}.data.data.detail.needed }}\n\n${origin}/app/credits`,
        options: {},
      },
      { credentials: { smtp: { id: "smtp-account", name: "SMTP account" } } },
    ),
  ];
  const connections = chain(WEBHOOK, "Compute signature", "Signed, fresh and the right event", "Current balance", "Send email");
  connections["Signed, fresh and the right event"]!.main.push([]);
  return workflow("Open Map SEO: low balance to email", nodes, connections);
}

export function isN8nTemplate(value: string): value is N8nTemplateFile {
  return (N8N_TEMPLATES as readonly string[]).includes(value);
}

export function n8nTemplate(file: N8nTemplateFile, origin: string): N8nWorkflow {
  const api = `${origin}/api/account/v1`;
  if (file === "openmapseo-new-review-slack.json") return newReviewSlack(api, origin);
  if (file === "openmapseo-weekly-grids-sheets.json") return weeklyGridsSheets(api);
  return lowBalanceEmail(api, origin);
}
