export type ConnectionSnippets = { mcpUrl: string; claudeCommand: string; mcpJson: string; curl: string };

export function connectionSnippets(base: string, key: string): ConnectionSnippets {
  const mcpUrl = `${base}/api/account/mcp`;
  const authorization = `Authorization: Bearer ${key}`;
  return {
    mcpUrl,
    claudeCommand: `claude mcp add --transport http app ${mcpUrl} --header "${authorization}"`,
    mcpJson: JSON.stringify({ mcpServers: { app: { type: "http", url: mcpUrl, headers: { Authorization: `Bearer ${key}` } } } }, null, 2),
    curl: `curl ${base}/api/account/v1 \\\n  -H "${authorization}"`,
  };
}
