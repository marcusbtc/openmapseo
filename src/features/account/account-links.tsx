import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import type { AccountOverview, GoogleLink } from "@/features/account/overview";
import { ProtectedEmailText } from "@/features/site/protected-email";
import { AppIcon, type IconName } from "@/ui/app/icons";
import Link from "@/ui/app/link";

function AccountLink({ href, icon, name, warn = false, children }: { href: string; icon: IconName; name: string; warn?: boolean; children: ReactNode }) {
  return (
    <Link href={href} className="ma-row ma-link">
      <span className="ma-icon" data-tone={warn ? "warn" : undefined}>
        <AppIcon name={icon} size={20} />
      </span>
      <span className="ma-row-text">
        <strong>{name}</strong>
        <span className={warn ? "oml-s oml-warn" : "oml-s"}>{children}</span>
      </span>
      <AppIcon name="chevron" size={20} />
    </Link>
  );
}

export async function AccountLinks({ overview: { profiles, team, google } }: { overview: AccountOverview }) {
  const t = await getTranslations("app.telas.account");
  const googleText = (link: GoogleLink) => (link.state === "connected" ? link.email ? <ProtectedEmailText address={link.email} /> : link.name : t(`google.${link.state}`));
  return (
    <section className="oml-card oml-compact ma-list" aria-labelledby="ma-here">
      <h2 id="ma-here" className="oml-h2">
        {t("here")}
      </h2>
      <AccountLink href="/app/locations" icon="mapPins" name={t("profiles")}>
        {t("profilesCount", { n: profiles })}
      </AccountLink>
      {google ? (
        <AccountLink href="/app/connections" icon="plug" name={t("googleName")} warn={google.state !== "connected"}>
          {googleText(google)}
        </AccountLink>
      ) : null}
      {team ? (
        <AccountLink href="/app/team" icon="users" name={t("team")}>
          {t("people", { n: team.people })}
          {team.invites > 0 ? ` · ${t("invites", { n: team.invites })}` : null}
        </AccountLink>
      ) : null}
    </section>
  );
}
