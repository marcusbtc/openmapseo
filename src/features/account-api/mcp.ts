import "server-only";

import { errorBody, INTERNAL_ERROR } from "./failures";
import { agentSet, innerCall, type AgentSet } from "./agent-set/sets";
import { AccountApiError, inputJsonSchema, outputJsonSchema, type AccountContext } from "./tools";
import { runAccountAction } from "./run";
import { NEW_PERSON_STEPS } from "@/features/mcp-auth/instructions";
import { listWidgetResources, readWidgetResource } from "@/features/mcp-widgets/resources";
import { toolUi } from "@/features/mcp-widgets/widgets";

const SUPPORTED_PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "openmapseo", title: "Open Map SEO", version: "1.1.0" };
const INSTRUCTIONS =
  "Open Map SEO tools for Google Business Profile and local SEO. Start with get_account: it lists what this key can do now. tools/list has only the tools that this key's scopes and the role of its person allow. If it says locked, the account has not bought credits yet: call list_credit_packs, then create_checkout, show the person the link or the QR code to pay, then call get_checkout with wait_seconds until it is paid; every tool opens then with the same key. Tools that need the run scope spend credits or change what the public sees on Google; get_credits has the balance and the price in force of each one; the costs in tool descriptions are regular prices. Before a call that spends credits, tell the person what it costs and wait for a yes. Send idempotency_key on those to retry without paying twice. Tools work on the main profile unless profile_id is sent; list_profiles has the ids and set_main_profile changes the main one. A failed call returns isError with the text code: message and _meta.error { code, status, message }: branch on code. publish_review_reply, approve_review_replies_bulk and publish_google_post change what the public sees on Google. create_checkout returns a payment link for a person to open.";

export const MCP_PARSE_ERROR = -32700;
export const MCP_AUTH_ERROR = -32001;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const RESOURCE_NOT_FOUND = -32002;

type McpId = string | number | null | undefined;
type McpMessage = { jsonrpc?: string; id?: McpId; method?: string; params?: Record<string, unknown> };

const mcpResult = (id: McpId, result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
export const mcpError = (id: McpId, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

function initialize(message: McpMessage, set: AgentSet) {
  const requested = String(message.params?.protocolVersion ?? "");
  return mcpResult(message.id, {
    protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0],
    capabilities: { tools: { listChanged: false }, resources: { listChanged: false } },
    serverInfo: SERVER_INFO,
    instructions: set.instructions ?? `${NEW_PERSON_STEPS} ${INSTRUCTIONS}`,
  });
}

const CARD_DATA = "openmapseo/card";
const LONG_TEXT_LENGTH = 500;

const enforcedOnlyByServer = (keyword: string, value: unknown) =>
  keyword === "minLength" || (keyword === "maxLength" && typeof value === "number" && value < LONG_TEXT_LENGTH) || (keyword === "additionalProperties" && value === false);

function leanSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(leanSchema);
  if (!node || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([keyword, value]) => !enforcedOnlyByServer(keyword, value))
      .map(([keyword, value]) => [keyword, keyword === "properties" ? Object.fromEntries(Object.entries(value as object).map(([field, schema]) => [field, leanSchema(schema)])) : leanSchema(value)]),
  );
}

async function listTools(context: AccountContext, message: McpMessage, set: AgentSet) {
  const tools = (await set.listed(context)).map((action) => ({
    name: action.name,
    description: action.description,
    inputSchema: leanSchema(inputJsonSchema(action)),
    outputSchema: outputJsonSchema(action),
    annotations: { readOnlyHint: action.method === "GET", destructiveHint: action.destructive === true, idempotentHint: action.method === "GET" || action.idempotency !== undefined },
    ...toolUi(action.name),
  }));
  return mcpResult(message.id, { tools });
}

function imageBlock(dataUrl: string | null): Array<{ type: "image"; data: string; mimeType: string }> {
  const match = dataUrl ? /^data:(image\/[a-z]+);base64,(.+)$/.exec(dataUrl) : null;
  return match ? [{ type: "image", data: match[2]!, mimeType: match[1]! }] : [];
}

async function callTool(context: AccountContext, message: McpMessage, set: AgentSet) {
  const name = String(message.params?.name ?? "");
  const { action, args, refused } = innerCall(set, name, (message.params?.arguments ?? {}) as Record<string, unknown>);
  if (!action) return mcpError(message.id, INVALID_PARAMS, `Unknown tool: ${name}`);
  try {
    if (refused) throw new AccountApiError(400, "invalid_params", refused);
    const data = await runAccountAction(context, action, await set.prepared(context, args));
    const text = action.format === "csv" ? (data as { csv: string }).csv : JSON.stringify(data);
    const image = imageBlock(action.image?.(data) ?? null);
    return mcpResult(message.id, { content: [{ type: "text", text }, ...image], structuredContent: data, isError: false, ...(action.card ? { _meta: { [CARD_DATA]: await action.card(context, data) } } : {}) });
  } catch (error) {
    if (!(error instanceof AccountApiError)) console.error("[account-mcp]", error);
    const body = errorBody(error instanceof AccountApiError ? error : INTERNAL_ERROR);
    return mcpResult(message.id, { content: [{ type: "text", text: `${body.code}: ${body.message}` }], _meta: { error: body }, isError: true });
  }
}

async function readResource(message: McpMessage) {
  const uri = String(message.params?.uri ?? "");
  const resource = await readWidgetResource(uri);
  return resource ? mcpResult(message.id, resource) : mcpError(message.id, RESOURCE_NOT_FOUND, `Resource not found: ${uri}`);
}

async function handleMessage(context: AccountContext, message: McpMessage, set: AgentSet): Promise<unknown | null> {
  const isNotification = message.id === undefined;
  switch (message.method) {
    case "initialize":
      return initialize(message, set);
    case "ping":
      return isNotification ? null : mcpResult(message.id, {});
    case "tools/list":
      return listTools(context, message, set);
    case "tools/call":
      return callTool(context, message, set);
    case "resources/list":
      return mcpResult(message.id, { resources: listWidgetResources() });
    case "resources/templates/list":
      return mcpResult(message.id, { resourceTemplates: [] });
    case "resources/read":
      return readResource(message);
    default:
      return isNotification ? null : mcpError(message.id, METHOD_NOT_FOUND, `Method not supported: ${message.method ?? "(empty)"}`);
  }
}

export async function handleMcpMessages(context: AccountContext, messages: unknown[], tools: string | null = null): Promise<unknown[]> {
  const set = agentSet(tools);
  const replies: unknown[] = [];
  for (const message of messages) {
    const reply = await handleMessage(context, message as McpMessage, set);
    if (reply) replies.push(reply);
  }
  return replies;
}
