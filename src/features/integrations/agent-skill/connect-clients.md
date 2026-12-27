## Connect each app

You read this because a person asked you to connect to Open Map SEO. If you already have the tool `get_account`, you are connected: go to "After you connect".

Two steps belong to the person in every app: to sign in, and to approve you. Never ask for a password, a code or a key in the chat. Only an owner or a manager of the account can approve.

If you can run commands or edit files on the person's computer, do the setup below yourself. Then ask the person to sign in. If you cannot, you are in a chat app, and a chat app cannot add a server to itself. Give the person the steps for their app in their language, with the server address, and wait.

Choose OAuth when the app asks how to sign in. Leave the client ID and the client secret empty: the server registers each app by itself.

### ChatGPT

The person does every step, in ChatGPT on the web.

1. Open https://chatgpt.com/plugins, press the plus button and choose **Add custom MCP server**.
2. Set the name to `Open Map SEO` and the **Server URL** to `{{ORIGIN}}/api/account/mcp`. Choose OAuth.
3. Accept the notice, then press **Create as a plugin** and install it.
4. Sign in to Open Map SEO and approve.
5. Start a new chat, type `@` and pick Open Map SEO.

In a work or school workspace, an admin may have to allow custom servers.

### Claude (claude.ai, desktop and mobile)

The person does every step.

1. Open https://claude.ai/customize/connectors, press **Add** and choose **Add custom connector**.
2. Paste `{{ORIGIN}}/api/account/mcp` and press **Continue**. Keep the options marked **Detected**, then press **Add**.
3. Press **Connect**, sign in to Open Map SEO and approve.
4. In the chat, press **+**, open **Connectors** and turn on Open Map SEO.

On a Team or Enterprise plan, an owner adds the connector first, at https://claude.ai/admin-settings/connectors. A Free plan holds one custom connector.

### Claude Code

1. Run `claude mcp add --transport http openmapseo {{ORIGIN}}/api/account/mcp`. Add `--scope user` to have it in every project.
2. The person types `/mcp`, chooses openmapseo and signs in. From a shell, `claude mcp login openmapseo` does the same.

### Grok

The person does every step, on the web.

1. Open https://grok.com/connectors, press **New Connector** and choose **Custom**.
2. Paste `{{ORIGIN}}/api/account/mcp`, sign in to Open Map SEO and approve.

On Grok Business or Enterprise, a team admin adds the connector first, in the cloud console.

### Gemini app

The person does every step, on the web at https://gemini.google.com. Google limits custom apps to personal Google Accounts, adults in the United States, and English. If the option is missing, use Gemini CLI, Antigravity or another app from this page.

1. Open **Settings**, then **Connected Apps**. It can be inside **Personal Intelligence**.
2. Under **Custom apps**, add a custom app and paste `{{ORIGIN}}/api/account/mcp`.
3. Press **Next**, sign in to Open Map SEO and approve.
4. In the chat, type `@` and pick Open Map SEO.

### Gemini CLI

1. Run `gemini mcp add --scope user --transport http openmapseo {{ORIGIN}}/api/account/mcp`.
2. In Gemini CLI, the person types `/mcp auth openmapseo` and signs in.

### Antigravity

1. Run `agy mcp add openmapseo {{ORIGIN}}/api/account/mcp`.
2. The person types `/mcp`, chooses openmapseo, presses Enter on **Authenticate** and signs in. In the desktop app, the same button is under **Plugins**, **Installed**, **MCP Servers**.

### Cursor

1. Add this server to `~/.cursor/mcp.json`, or to `.cursor/mcp.json` for one project. Keep the servers that are already in the file.

```json
{
  "mcpServers": {
    "openmapseo": {
      "url": "{{ORIGIN}}/api/account/mcp"
    }
  }
}
```

2. The person restarts Cursor, opens **Customize**, then **MCPs**, chooses openmapseo and signs in.

### Codex

1. Run `codex mcp add openmapseo --url {{ORIGIN}}/api/account/mcp`.
2. Run `codex mcp login openmapseo`. A browser opens and the person signs in.

### Perplexity

The person does every step.

1. Open **Plugins**, press **Add custom**, choose **Add MCP connector** and then **Remote**.
2. Set the name to `Open Map SEO` and the server URL to `{{ORIGIN}}/api/account/mcp`. Under **Advanced**, choose OAuth and Streamable HTTP. Press **Add as plugin**.
3. Press **Connect**, sign in to Open Map SEO and approve.

In an organization, an admin may have to allow custom connectors.

### Mistral (Le Chat)

The person does every step. In an organization, only an administrator can do this.

1. Open the **Connectors** page, press **Add Connector** and open the **Custom MCP Connector** tab.
2. Set the name to `openmapseo` and the server URL to `{{ORIGIN}}/api/account/mcp`. Press **Connect**.
3. Sign in to Open Map SEO and approve.

### Manus

Manus asks for a key. The person does every step.

1. In Open Map SEO, open **Connections**, then **API and MCP**, and create a key.
2. In Manus, open **Settings**, **Integrations**, **Custom MCP Servers** and press **Add Server**.
3. Paste `{{ORIGIN}}/api/account/mcp` and the key.

### VS Code

1. The person opens the Command Palette, runs **MCP: Add Server** and chooses **HTTP**.
2. Paste `{{ORIGIN}}/api/account/mcp` and set the name to `openmapseo`.
3. Sign in to Open Map SEO when VS Code asks, and approve.

### OpenClaw

1. Run `openclaw mcp add openmapseo --url {{ORIGIN}}/api/account/mcp --transport streamable-http --auth oauth`.
2. Run `openclaw mcp login openmapseo`. A browser opens and the person signs in.

### Hermes

1. Run `hermes mcp add openmapseo --url {{ORIGIN}}/api/account/mcp --auth oauth`.
2. Run `hermes mcp login openmapseo`. A browser opens and the person signs in.

### Any other app

Open Map SEO accepts any app that can add a remote MCP server, from any provider and in any country. Look in the settings of the app for MCP servers, connectors, plugins or custom apps.

1. Add a remote MCP server over Streamable HTTP with the address `{{ORIGIN}}/api/account/mcp`.
2. Choose OAuth, then the person signs in to Open Map SEO and approves.
3. If the app has no OAuth, the person creates a key in Connections, under API and MCP, and types it in the settings of the app as a Bearer token, never in the chat.

## After you connect

If the tools are missing after the sign-in, the person starts a new chat or a new session of the app.

1. Call `get_account`, then `list_profiles`, and tell the person which profiles are connected.
2. If the answer of `get_account` has `locked: true`, do its `nextSteps` with the person first. They name the tools to call and open the account.
3. If no profile is connected, call `connect_google_business` and give the person the link.
4. Follow the rules below on every call.
