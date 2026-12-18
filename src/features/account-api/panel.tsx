"use client";

import Link from "next/link";
import { Check, Copy, KeyRound, TriangleAlert } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useId, useState, useTransition } from "react";

import type { NewKeyResult, RevokeResult } from "@/features/account-api/actions";
import { ACCOUNT_SCOPES, type AccountScope } from "@/features/account-api/scopes";
import { formatDate } from "@/platform/i18n/dates";

type AccountKeySummary = {
  id: string;
  name: string;
  prefix: string;
  scopes: AccountScope[];
  createdAt: string;
  lastUsedAt: string | null;
};

type ToolSummary = {
  name: string;
  scope: AccountScope | "any";
  description: string;
};

type PanelT = ReturnType<typeof useTranslations>;

const SCOPE_LABEL_KEYS: Record<AccountScope, { label: string; hint: string }> = {
  read: { label: "scopeRead", hint: "scopeReadHint" },
  write: { label: "scopeWrite", hint: "scopeWriteHint" },
  run: { label: "scopeRun", hint: "scopeRunHint" },
  billing: { label: "scopeBilling", hint: "scopeBillingHint" },
};
const COPIED_FEEDBACK_MS = 1800;

function keyDate(locale: string, iso: string): string {
  return formatDate(iso, locale, { day: "2-digit", month: "short", year: "numeric" });
}

function lastUsedText(iso: string | null, now: number, t: PanelT, locale: string): string {
  if (!iso) return t("neverUsed");
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 2) return t("usedNow");
  if (minutes < 60) return t("usedMinAgo", { min: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return t("usedHoursAgo", { h: hours });
  return t("usedOn", { date: keyDate(locale, iso) });
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useTranslations("app.telas.apiPanel");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_FEEDBACK_MS);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button type="button" className="oml-btn2 oml-sm cx-api-copy" aria-live="polite" onClick={copy}>
      {copied ? <Check size={16} strokeWidth={2} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.8} aria-hidden="true" />}
      {copied ? t("copied") : label}
    </button>
  );
}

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

type KeyRowProps = {
  accountKey: AccountKeySummary;
  canEdit: boolean;
  now: number;
  confirming: boolean;
  pending: boolean;
  onAskRevoke: () => void;
  onCancel: () => void;
  onRevoke: () => void;
};

function KeyRow({ accountKey, canEdit, now, confirming, pending, onAskRevoke, onCancel, onRevoke }: KeyRowProps) {
  const t = useTranslations("app.telas.apiPanel");
  const locale = useLocale();
  return (
    <li className="cx-api-row">
      <span className="cx-api-icon" aria-hidden="true">
        <KeyRound size={18} strokeWidth={1.8} />
      </span>
      <div className="cx-api-row-text">
        <p className="cx-api-name">{accountKey.name}</p>
        <p className="cx-api-meta">
          <code>{accountKey.prefix}…</code> · {t("createdOn", { date: keyDate(locale, accountKey.createdAt) })} ·{" "}
          {lastUsedText(accountKey.lastUsedAt, now, t, locale)}
        </p>
      </div>
      <ul className="cx-api-scopes" aria-label={t("scopes")}>
        {accountKey.scopes.map((scope) => (
          <li key={scope}>{t(SCOPE_LABEL_KEYS[scope].label)}</li>
        ))}
      </ul>
      {!canEdit ? null : confirming ? (
        <div className="cx-api-confirm">
          <button type="button" className="oml-btn oml-danger oml-sm" disabled={pending} onClick={onRevoke}>
            {pending ? t("revoking") : t("revokeNow")}
          </button>
          <button type="button" className="oml-btn2 oml-sm" onClick={onCancel}>
            {t("cancel")}
          </button>
        </div>
      ) : (
        <button type="button" className="oml-btn2 oml-sm" onClick={onAskRevoke}>
          {t("revoke")}
        </button>
      )}
    </li>
  );
}

type AccountApiPanelProps = {
  accountKeys: AccountKeySummary[];
  tools: ToolSummary[];
  base: string;
  canEdit: boolean;
  now: number;
  actions: {
    create: (form: FormData) => Promise<NewKeyResult>;
    revoke: (id: string) => Promise<RevokeResult>;
  };
  createButton?: "oml-btn" | "oml-btn2";
};

export function AccountApiPanel({ accountKeys, tools, base, canEdit, now, actions, createButton = "oml-btn" }: AccountApiPanelProps) {
  const t = useTranslations("app.telas.apiPanel");
  const id = useId();
  const [newKey, setNewKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRevoke, setConfirmRevoke] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const snippets = connectionSnippets(base, newKey ?? t("exampleKey"));

  function revoke(keyId: string) {
    startTransition(async () => {
      const result = await actions.revoke(keyId);
      setConfirmRevoke(null);
      setError(result.ok ? null : (result.message ?? t("revokeError")));
    });
  }

  function create(form: FormData) {
    startTransition(async () => {
      const result = await actions.create(form);
      if (!result.ok) return setError(result.message);
      setNewKey(result.key);
      setError(null);
    });
  }

  return (
    <div className="cx-api">
      <div className="cx-api-column">
        <section className="oml-card" aria-labelledby={`${id}-keys`}>
          <div className="cx-connections-section-header">
            <h2 id={`${id}-keys`} className="cx-connections-section-title">
              {t("yourKeys")}
            </h2>
            <p className="cx-connections-section-support">{t("keysLede")}</p>
          </div>

          {newKey ? (
            <div className="cx-api-new" role="status">
              <p className="cx-api-new-title">
                <TriangleAlert size={18} strokeWidth={2} aria-hidden="true" />
                {t("copyNow")}
              </p>
              <code className="oml-in oml-code oml-code-key">{newKey}</code>
              <div className="cx-api-new-actions">
                <CopyButton text={newKey} label={t("copyKey")} />
                <button type="button" className="oml-btn2 oml-sm" onClick={() => setNewKey(null)}>
                  {t("savedKey")}
                </button>
              </div>
            </div>
          ) : null}

          {accountKeys.length > 0 ? (
            <ul className="cx-api-list">
              {accountKeys.map((accountKey) => (
                <KeyRow
                  key={accountKey.id}
                  accountKey={accountKey}
                  canEdit={canEdit}
                  now={now}
                  confirming={confirmRevoke === accountKey.id}
                  pending={pending}
                  onAskRevoke={() => setConfirmRevoke(accountKey.id)}
                  onCancel={() => setConfirmRevoke(null)}
                  onRevoke={() => revoke(accountKey.id)}
                />
              ))}
            </ul>
          ) : (
            <p className="oml-empty oml-inline">{t("noActiveKeys")}</p>
          )}

          {canEdit ? (
            <form className="cx-api-form" autoComplete="off" action={create}>
              <label className="oml-lb">
                {t("keyName")}
                <input name="name" className="oml-in" required minLength={2} maxLength={60} placeholder={t("keyNamePlaceholder")} />
              </label>
              <fieldset className="cx-api-choice">
                <legend className="oml-lb">{t("whatItCanDo")}</legend>
                {ACCOUNT_SCOPES.map((scope) => (
                  <label key={scope} className="oml-tile oml-choice oml-choice-row cx-api-option">
                    <input type="checkbox" name="scopes" value={scope} defaultChecked={scope === "read"} />
                    <span>
                      <strong>{t(SCOPE_LABEL_KEYS[scope].label)}</strong>
                      {t(SCOPE_LABEL_KEYS[scope].hint)}
                    </span>
                  </label>
                ))}
              </fieldset>
              <div className="cx-api-form-footer">
                <button type="submit" className={createButton} disabled={pending}>
                  {pending ? t("creating") : t("createKey")}
                </button>
                {error ? (
                  <p role="alert" className="oml-notice" data-tone="bad">
                    {error}
                  </p>
                ) : null}
              </div>
            </form>
          ) : (
            <p className="oml-s">{t("ownerOnly")}</p>
          )}
        </section>

        <details className="oml-card oml-fold">
          <summary>
            <h2 className="oml-h2">{t("tools")}</h2>
            <span className="oml-s">{tools.length}</span>
          </summary>
          <p className="cx-connections-section-support">{t("toolsLede")}</p>
          <p className="oml-s" data-tools-language="">
            {t("toolsLanguage")}
          </p>
          <ul className="cx-api-tools">
            {tools.map((tool) => (
              <li key={tool.name}>
                <code>{tool.name}</code>
                <span className="cx-api-tool-scope">{tool.scope === "any" ? t("anyKey") : t(SCOPE_LABEL_KEYS[tool.scope].label)}</span>
                <span className="cx-api-tool-text">{tool.description}</span>
              </li>
            ))}
          </ul>
        </details>
      </div>

      <section className="oml-card" aria-labelledby={`${id}-mcp`}>
        <div className="cx-connections-section-header">
          <h2 id={`${id}-mcp`} className="cx-connections-section-title">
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
    </div>
  );
}
