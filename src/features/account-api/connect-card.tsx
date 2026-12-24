"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { CopyButton } from "@/features/account-api/copy-button";
import { connectionSnippets } from "@/features/account-api/snippets";
import { docsHref } from "@/platform/public-site/links";

const WAYS = ["signIn", "claudeCode", "cursor", "rest"] as const;
type Way = (typeof WAYS)[number];

export function ConnectCard({ headingId, base, newKey }: { headingId: string; base: string; newKey: string | null }) {
  const t = useTranslations("app.telas.apiPanel");
  const [way, setWay] = useState<Way>("signIn");
  const snippets = connectionSnippets(base, newKey ?? t("exampleKey"));
  const shown = {
    signIn: { code: snippets.mcpUrl, copy: t("copy") },
    claudeCode: { code: snippets.claudeCommand, copy: t("copyCommand") },
    cursor: { code: snippets.mcpJson, copy: t("copyJson") },
    rest: { code: snippets.curl, copy: t("copyCommand") },
  }[way];

  return (
    <section className="oml-card" aria-labelledby={headingId}>
      <h2 id={headingId} className="cx-connections-section-title">
        {t("connectMcp")}
      </h2>
      <div className="oml-seg cx-api-ways" role="group" aria-label={t("waysLabel")}>
        {WAYS.map((item) => (
          <button key={item} type="button" aria-pressed={item === way} onClick={() => setWay(item)}>
            {t(`way.${item}`)}
          </button>
        ))}
      </div>
      <div className="cx-api-block" aria-live="polite">
        <p className="oml-p">{way === "signIn" ? t("signInHint") : newKey ? t("keyHintNew") : t("keyHint", { placeholder: t("exampleKey") })}</p>
        <pre className="oml-in oml-code cx-api-pre">{shown.code}</pre>
        <CopyButton key={way} text={shown.code} label={shown.copy} />
      </div>
      <div className="cx-api-more">
        <p className="oml-s">{t("automationLede")}</p>
        <div className="cx-api-new-actions">
          <Link prefetch={false} className="oml-btn3 oml-sm" href={docsHref("/docs/automation")}>
            {t("automationLink")}
          </Link>
          <a className="oml-btn3 oml-sm" href="/integrations/agent-skill.zip" download>
            {t("agentSkill")}
          </a>
        </div>
      </div>
    </section>
  );
}
