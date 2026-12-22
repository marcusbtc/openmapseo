export const AGENTS = [
  { id: "claude-code", name: "Claude Code" },
  { id: "cursor", name: "Cursor" },
  { id: "chatgpt", name: "ChatGPT" },
  { id: "grok", name: "Grok" },
  { id: "codex", name: "Codex" },
  { id: "gemini-cli", name: "Gemini CLI" },
  { id: "perplexity", name: "Perplexity" },
  { id: "manus", name: "Manus" },
  { id: "openclaw", name: "OpenClaw" },
  { id: "hermes", name: "Hermes" },
] as const;

const HERO_COUNT = 4;

export const AGENTS_IN_HERO = AGENTS.slice(0, HERO_COUNT);

export const AGENTS_BEHIND_MORE = AGENTS.slice(HERO_COUNT);

export type AgentId = (typeof AGENTS)[number]["id"];

export type AgentSetup = { shows: "terminal" | "mcp.json" | "address"; code: string; steps: readonly string[] };

export const AGENT_ASKS = [
  { key: "askGrid", tools: ["list_grids", "get_grid"] },
  { key: "askReviews", tools: ["list_reviews", "draft_review_replies_bulk"] },
  { key: "askPosts", tools: ["create_post_draft", "schedule_post"] },
] as const;

const SERVER_NAME = "openmapseo";

const terminal = (steps: readonly string[], ...lines: string[]): AgentSetup => ({ shows: "terminal", code: lines.join("\n"), steps });

const address = (url: string, ...steps: string[]): AgentSetup => ({ shows: "address", code: url, steps });

const SETUPS: Record<AgentId, (url: string) => AgentSetup> = {
  "claude-code": (url) => terminal(["runLine", "claudeCode"], `claude mcp add --transport http ${SERVER_NAME} ${url}`),
  cursor: (url) => ({ shows: "mcp.json", code: JSON.stringify({ mcpServers: { [SERVER_NAME]: { url } } }, null, 2), steps: ["cursorAdd", "cursorSignIn"] }),
  chatgpt: (url) => address(url, "chatgptOpen", "chatgptPaste", "chatgptCreate"),
  grok: (url) => address(url, "grokOpen", "grokPaste"),
  codex: (url) => terminal(["runLines", "browser"], `codex mcp add ${SERVER_NAME} --url ${url}`, `codex mcp login ${SERVER_NAME}`),
  "gemini-cli": (url) => terminal(["runLine", "gemini"], `gemini mcp add --scope user --transport http ${SERVER_NAME} ${url}`),
  perplexity: (url) => address(url, "perplexityOpen", "perplexityPaste", "perplexityConnect"),
  manus: (url) => address(url, "manusKey", "manusOpen", "manusPaste"),
  openclaw: (url) => terminal(["runLines", "browser"], `openclaw mcp add ${SERVER_NAME} --url ${url} --transport streamable-http --auth oauth`, `openclaw mcp login ${SERVER_NAME}`),
  hermes: (url) => terminal(["runLines", "browser"], `hermes mcp add ${SERVER_NAME} --url ${url} --auth oauth`, `hermes mcp login ${SERVER_NAME}`),
};

export function mcpAddress(base: string): string {
  return `${base}/api/account/mcp`;
}

export function installFileAddress(base: string): string {
  return `${base}/openmapseo.md`;
}

export function agentSetup(id: AgentId, url: string): AgentSetup {
  return SETUPS[id](url);
}

export function cursorInstallLink(url: string): string {
  const config = Buffer.from(JSON.stringify({ url })).toString("base64");
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=${SERVER_NAME}&config=${encodeURIComponent(config)}`;
}
