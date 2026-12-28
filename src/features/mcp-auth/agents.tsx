import { Bot } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { currentScope } from "@/features/team/scope";
import { can } from "@/platform/auth/roles";
import { formatDate } from "@/platform/i18n/dates";

import { revokeAgentAction } from "./agents-actions";
import { redirectHost } from "@/platform/auth/agents/redirect-uri";
import { ActionForm, PendingButton } from "@/ui/state/action-form";
import { activeAgents } from "./store";

import "./agents.css";

function shortDate(date: Date, locale: string): string {
  return formatDate(date, locale, { day: "2-digit", month: "short", year: "numeric" });
}

export async function ConnectedAgents({ accountId }: { accountId: string | null }) {
  const scope = await currentScope();
  if (!accountId || !scope || scope.accountId !== accountId) return null;
  const [agents, t, locale] = await Promise.all([activeAgents(accountId), getTranslations("mcpAuth.agents"), getLocale()]);
  const owner = can(scope.role, "gerirEquipe");
  return (
    <section className="oml-card ma-agents" aria-labelledby="ma-agents-title">
      <div className="cx-connections-section-header">
        <h2 id="ma-agents-title" className="cx-connections-section-title">
          {t("title")}
        </h2>
        <p className="cx-connections-section-support">{t("lede")}</p>
      </div>
      {agents.length === 0 ? (
        <p className="oml-s">{t("empty")}</p>
      ) : (
        <ul className="cx-api-list">
          {agents.map((agent) => {
            const hosts = [...new Set((Array.isArray(agent.client.redirectUris) ? agent.client.redirectUris : []).filter((uri): uri is string => typeof uri === "string").map(redirectHost))];
            return (
              <li key={agent.id} className="cx-api-row">
                <span className="cx-api-icon" aria-hidden="true">
                  <Bot size={16} />
                </span>
                <div className="cx-api-row-text">
                  <p className="cx-api-name">{agent.client.name}</p>
                  <p className="cx-api-meta">
                    {t("meta", {
                      person: agent.user.name || agent.user.email,
                      created: shortDate(agent.createdAt, locale),
                      used: agent.lastUsedAt ? shortDate(agent.lastUsedAt, locale) : t("never"),
                    })}
                  </p>
                  {hosts.length > 0 ? <p className="cx-api-meta oml-mono">{hosts.join(", ")}</p> : null}
                </div>
                <ul className="cx-api-scopes" aria-label={t("access")}>
                  {agent.scopes.map((item) => (
                    <li key={item}>{t(`scope.${item}`)}</li>
                  ))}
                </ul>
                {owner || agent.userId === scope.userId ? (
                  <ActionForm action={revokeAgentAction}>
                    <input type="hidden" name="id" value={agent.id} />
                    <PendingButton className="oml-btn2 oml-sm">
                      {t("revoke")}
                    </PendingButton>
                  </ActionForm>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
