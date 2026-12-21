"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { CopyButton } from "@/features/account-api/copy-button";

function connectionSnippets(base: string, key: string) {
  const mcpUrl = `${base}/api/account/mcp`;
  const authorization = `Authorization: Bearer ${key}`;
  return {
    mcpUrl,
    claudeCommand: `claude mcp add --transport http app ${mcpUrl} --header "${authorization}"`,
    mcpJson: JSON.stringify({ mcpServers: { app: { type: "http", url: mcpUrl, headers: { Authorization: `Bearer ${key}` } } } }, null, 2),
    curl: `curl ${base}/api/account/v1 \\\n  -H "${authorization}"`,
  };
}

export function ConnectCard({ headingId, base, newKey }: { headingId: string; base: string; newKey: string | null }) {
  const t = useTranslations("app.telas.apiPanel");
  const snippets = connectionSnippets(base, newKey ?? t("exampleKey"));

  return (
    <section className="oml-card" aria-labelledby={headingId}>
      <div className="cx-connections-section-header">
        <h2 id={headingId} className="cx-connections-section-title">
          {t("connectMcp")}
        </h2>
        <p className="cx-connections-section-support">{newKey ? t("mcpLedeNew") : t("mcpLedeReplace")}</p>
      </div>

      <div className="cx-api-block">
        <p className="oml-lb">{t("serverUrl")}</p>
        <div className="cx-api-code-row">
          <code className="oml-in oml-code cx-api-code">{snippets.mcpUrl}</code>
          <CopyButton text={snippets.mcpUrl} label={t("copy")} />
        </div>
      </div>

      <div className="cx-api-block">
        <p className="oml-lb">{t("claudeCode")}</p>
        <pre className="oml-in oml-code cx-api-pre">{snippets.claudeCommand}</pre>
        <CopyButton text={snippets.claudeCommand} label={t("copyCommand")} />
      </div>

      <div className="cx-api-block">
        <p className="oml-lb">{t("cursorJson")}</p>
        <pre className="oml-in oml-code cx-api-pre">{snippets.mcpJson}</pre>
        <CopyButton text={snippets.mcpJson} label={t("copyJson")} />
      </div>

      <div className="cx-api-block">
        <p className="oml-lb">{t("restApi")}</p>
        <pre className="oml-in oml-code cx-api-pre">{snippets.curl}</pre>
      </div>

      <div className="cx-api-block">
        <p className="oml-lb">{t("automationTitle")}</p>
        <p className="oml-s">{t("automationLede")}</p>
        <div className="cx-api-new-actions">
          <Link className="oml-btn2 oml-sm" href="/docs/automation">
            {t("automationLink")}
          </Link>
          <a className="oml-btn2 oml-sm" href="/integrations/agent-skill.zip" download>
            {t("agentSkill")}
          </a>
        </div>
      </div>
    </section>
  );
}
