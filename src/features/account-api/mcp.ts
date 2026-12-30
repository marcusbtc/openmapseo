import "server-only";

import { errorBody, INTERNAL_ERROR } from "./failures";
import { declinedInWindow, NeedsApproval } from "./agent-set/approval";
import type { AgentSet } from "./agent-set/agent-set";
import { agentSet, innerCall } from "./agent-set/sets";
import { approvalWindow, cacheable, canAskPerson, completed, discovered, refusedVersion, windowAnswer, type McpId, type McpMessage } from "./mcp-stateless";
import type { AccountAction } from "./action";
import { AccountApiError, inputJsonSchema, outputJsonSchema, type AccountContext } from "./tools";
import { runAccountAction } from "./run";
import { listWidgetResources, readWidgetResource } from "@/features/mcp-widgets/resources";
import { toolUi } from "@/features/mcp-widgets/widgets";

const SUPPORTED_PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "openmapseo", title: "Open Map SEO", version: "1.1.0" };

export const MCP_PARSE_ERROR = -32700;
export const MCP_AUTH_ERROR = -32001;
const METHOD_NOT_FOUND = -32601;
const INVALID_PARAMS = -32602;
const RESOURCE_NOT_FOUND = -32002;

const CAPABILITIES = { tools: { listChanged: false }, resources: { listChanged: false } };

const mcpResult = (id: McpId, result: unknown) => ({ jsonrpc: "2.0", id: id ?? null, result });
export const mcpError = (id: McpId, code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

function initialize(context: AccountContext, message: McpMessage, set: AgentSet) {
  const requested = String(message.params?.protocolVersion ?? "");
  return mcpResult(message.id, {
    protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[0],
    capabilities: CAPABILITIES,
    serverInfo: SERVER_INFO,
    instructions: set.instructions(context),
  });
}

const CARD_DATA = "openmapseo/card";
const CARD_APPROVAL = "openmapseo/approval";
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

function annotations(action: AccountAction) {
  return {
    ...(action.title ? { title: action.title } : {}),
    readOnlyHint: action.method === "GET",
    destructiveHint: action.destructive === true,
    idempotentHint: action.method === "GET" || action.idempotency !== undefined,
    ...(action.openWorld === undefined ? {} : { openWorldHint: action.openWorld }),
  };
}

async function listTools(context: AccountContext, message: McpMessage, set: AgentSet) {
  const tools = (await set.listed(context)).map((action) => ({
    name: action.name,
    ...(action.title ? { title: action.title } : {}),
    description: action.description,
    inputSchema: leanSchema(inputJsonSchema(action)),
    outputSchema: outputJsonSchema(action),
    annotations: annotations(action),
    ...toolUi(action.name),
  }));
  return mcpResult(message.id, { tools, ...cacheable(message) });
}

function imageBlock(dataUrl: string | null): Array<{ type: "image"; data: string; mimeType: string }> {
  const match = dataUrl ? /^data:(image\/[a-z]+);base64,(.+)$/.exec(dataUrl) : null;
  return match ? [{ type: "image", data: match[2]!, mimeType: match[1]! }] : [];
}

async function callTool(context: AccountContext, message: McpMessage, set: AgentSet) {
  const name = String(message.params?.name ?? "");
  const call = innerCall(set, name, (message.params?.arguments ?? {}) as Record<string, unknown>);
  if (!call) return mcpError(message.id, INVALID_PARAMS, `Unknown tool: ${name}`);
  try {
    if ("refused" in call) throw new AccountApiError(400, "invalid_params", call.refused);
    const { action, args } = call;
    const approval = windowAnswer(message);
    if (approval === "declined") throw declinedInWindow();
    const data = await runAccountAction({ ...context, approval }, action, await set.prepared(context, args));
    const text = action.format === "csv" ? (data as { csv: string }).csv : JSON.stringify(data);
    const image = imageBlock(action.image?.(data) ?? null);
    return mcpResult(message.id, { content: [{ type: "text", text }, ...image], structuredContent: data, isError: false, ...(action.card ? { _meta: { [CARD_DATA]: await action.card(context, data) } } : {}) });
  } catch (error) {
    if (error instanceof NeedsApproval && !error.url) return mcpResult(message.id, approvalWindow(error));
    if (!(error instanceof AccountApiError)) console.error("[account-mcp]", error);
    const body = errorBody(error instanceof AccountApiError ? (set.explained?.(error) ?? error) : INTERNAL_ERROR);
    return mcpResult(message.id, { content: [{ type: "text", text: `${body.code}: ${body.message}` }], _meta: { error: body, ...(error instanceof NeedsApproval && error.pass ? { [CARD_APPROVAL]: error.pass } : {}) }, isError: true });
  }
}

async function readResource(message: McpMessage) {
  const uri = String(message.params?.uri ?? "");
  const resource = await readWidgetResource(uri);
  return resource ? mcpResult(message.id, { ...resource, ...cacheable(message) }) : mcpError(message.id, RESOURCE_NOT_FOUND, `Resource not found: ${uri}`);
}

async function handleMessage(context: AccountContext, message: McpMessage, set: AgentSet): Promise<unknown | null> {
  const isNotification = message.id === undefined;
  switch (message.method) {
    case "initialize":
      return initialize(context, message, set);
    case "server/discover":
      return mcpResult(message.id, discovered({ capabilities: CAPABILITIES, instructions: set.instructions(context), serverInfo: SERVER_INFO }));
    case "ping":
      return isNotification ? null : mcpResult(message.id, {});
    case "tools/list":
      return listTools(context, message, set);
    case "tools/call":
      return callTool(context, message, set);
    case "resources/list":
      return mcpResult(message.id, { resources: listWidgetResources(), ...cacheable(message) });
    case "resources/templates/list":
      return mcpResult(message.id, { resourceTemplates: [], ...cacheable(message) });
    case "resources/read":
      return readResource(message);
    default:
      return isNotification ? null : mcpError(message.id, METHOD_NOT_FOUND, `Method not supported: ${message.method ?? "(empty)"}`);
  }
}

export async function handleMcpMessages(context: AccountContext, messages: unknown[], tools: string | null = null): Promise<unknown[]> {
  const replies: unknown[] = [];
  for (const sent of messages) {
    const message = sent as McpMessage;
    const reply = refusedVersion(message) ?? (await handleMessage(context, message, agentSet(tools, canAskPerson(message) ? "dialog" : "link")));
    if (reply) replies.push(completed(message, reply));
  }
  return replies;
}
