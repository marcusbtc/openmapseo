import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { connectionSnippets } from "./snippets";

describe("connection snippets", () => {
  it("give Claude Code, MCP JSON and curl the same server address and Bearer header", () => {
    const snippets = connectionSnippets("https://openmapseo.com", "YOUR_KEY");
    assert.equal(snippets.mcpUrl, "https://openmapseo.com/api/account/mcp");
    assert.equal(snippets.claudeCommand, 'claude mcp add --transport http app https://openmapseo.com/api/account/mcp --header "Authorization: Bearer YOUR_KEY"');
    assert.deepEqual(JSON.parse(snippets.mcpJson), {
      mcpServers: { app: { type: "http", url: "https://openmapseo.com/api/account/mcp", headers: { Authorization: "Bearer YOUR_KEY" } } },
    });
    assert.equal(snippets.curl, 'curl https://openmapseo.com/api/account/v1 \\\n  -H "Authorization: Bearer YOUR_KEY"');
  });
});
