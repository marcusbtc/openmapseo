"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { removeIntegrationAction } from "@/features/settings/integration-actions";
import { IntegrationForm } from "@/features/settings/integration-form";
import type { Provider } from "@/features/settings/integration-catalog";
import { RemoveButton } from "@/features/settings/settings-form";
import type { AiConfig } from "@/platform/ai/text";
import type { IntegrationSummary } from "@/platform/config";

const HOSTED_AI: AiConfig["provider"] = "openmapseo";

export function AiConnection({ providers, saved, inUse }: { providers: Provider[]; saved?: IntegrationSummary[string]; inUse: string | null }) {
  const t = useTranslations("app.telas.integrations.ai");
  const offer = useTranslations("app.hosted.offer");
  const [chosenId, setChosenId] = useState(inUse ?? providers[0].id);
  const chosen = providers.find((provider) => provider.id === chosenId) ?? providers[0];
  const summary = saved?.providers[chosen.id];
  const hasKey = Boolean(summary?.apiKey?.filled);
  const status = chosen.id === inUse ? (hasKey ? t("inUse", { name: chosen.name }) : t("inUseServer", { name: chosen.name })) : hasKey ? t("kept", { name: chosen.name }) : null;
  return (
    <>
      {inUse === HOSTED_AI ? <p className="oml-s">{offer("aiInUse")}</p> : null}
      <p className="oml-s">{t("hint")}</p>
      <div className="oml-row">
        <div className="oml-seg" role="group" aria-label={t("which")}>
          {providers.map((provider) => (
            <button key={provider.id} type="button" aria-pressed={provider.id === chosen.id} onClick={() => setChosenId(provider.id)}>
              {provider.name}
            </button>
          ))}
        </div>
      </div>
      {status ? <p className="oml-s">{status}</p> : null}
      {chosen.id === "gemini" ? <p className="oml-s">{t("images")}</p> : null}
      <IntegrationForm key={chosen.id} group="ai" provider={chosen} summary={summary} />
      {hasKey ? (
        <div className="oml-row">
          <RemoveButton key={chosen.id} action={removeIntegrationAction.bind(null, "ai", chosen.id)} name={chosen.name} confirm={t("removeKey", { name: chosen.name })} />
        </div>
      ) : null}
    </>
  );
}
