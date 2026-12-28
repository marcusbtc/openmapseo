import { Bot } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";

import { currentScope } from "@/features/team/scope";
import { can } from "@/platform/auth/roles";
import { formatDate } from "@/platform/i18n/dates";

import { hasAgentThatAsks, MAX_CREDITS_PER_DAY, readAllowance } from "@/features/account-api/agent-set/allowance";

import { revokeAgentAction, setAllowanceAction } from "./agents-actions";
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
  const [agents, t, locale, allowance, asks] = await Promise.all([activeAgents(accountId), getTranslations("mcpAuth.agents"), getLocale(), readAllowance(accountId), hasAgentThatAsks(accountId)]);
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
      {asks && can(scope.role, "gerirConta") ? (
        <ActionForm action={setAllowanceAction} className="ma-limit" id="ma-limit">
          <div className="oml-col">
            <h3 className="cx-api-name">{t("limit.title")}</h3>
            <p className="oml-s" id="ma-limit-note">
              {t("limit.lede")}
            </p>
          </div>
          <label className="oml-s" htmlFor="ma-limit-credits">
            {t("limit.field")}
          </label>
          <div className="ma-limit-row">
            <input id="ma-limit-credits" className="oml-in oml-in-s" name="credits" type="number" min={0} max={MAX_CREDITS_PER_DAY} step={1} defaultValue={allowance.creditsPerDay} aria-describedby="ma-limit-note" />
            <PendingButton className="oml-btn2 oml-sm">
              {t("limit.save")}
            </PendingButton>
            {allowance.creditsPerDay ? <span className="oml-s">{t("limit.left", { left: allowance.left })}</span> : null}
          </div>
        </ActionForm>
      ) : null}
    </section>
  );
}
