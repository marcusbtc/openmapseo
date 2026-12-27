import { ExternalLink } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { oauthBaseUrl, redirectUri } from "@/platform/google-connection/oauth";
import { SERVER_VARIABLES, type ServerServiceId } from "@/features/settings/services";
import { CopyButton } from "@/ui/app/copy-button";

const PROVIDER: Record<ServerServiceId, { name: string; link: string }> = {
  google: { name: "Google Cloud", link: "https://console.cloud.google.com/apis/credentials" },
  data: { name: "DataForSEO", link: "https://app.dataforseo.com/api-access" },
};

async function CopyBlock({ lines }: { lines: string[] }) {
  const t = await getTranslations("app.telas.settings");
  return (
    <div className="set-copy">
      <pre className="oml-mono">{lines.join("\n")}</pre>
      <CopyButton text={lines.join("\n")} label={t("copy")} />
    </div>
  );
}

export async function ServerSetup({ service }: { service: ServerServiceId }) {
  const t = await getTranslations("app.telas.settings");
  const { name, link } = PROVIDER[service];
  return (
    <ol className="set-steps">
      <li>
        <p>{t(`service.${service}.getKey`)}</p>
        <a href={link} target="_blank" rel="noreferrer" className="oml-btn2 oml-sm">
          {t("openProvider", { name })} <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
        </a>
      </li>
      {service === "google" ? (
        <li>
          <p>{t("returnAddresses")}</p>
          <CopyBlock lines={[`${oauthBaseUrl()}/api/auth/callback/google`, redirectUri("google-empresa")]} />
        </li>
      ) : null}
      <li>
        <p>{t("addToServer")}</p>
        <CopyBlock lines={SERVER_VARIABLES[service].map((variable) => `${variable}=""`)} />
      </li>
    </ol>
  );
}
