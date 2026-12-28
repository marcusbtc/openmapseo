import { ChevronRight, Palette, Plug, UserRound, Users, type LucideIcon } from "lucide-react";
import { getTranslations } from "next-intl/server";

import Link from "@/ui/app/link";
import { OpenOnly } from "@/ui/app/opens";

export async function ElsewhereCard({ people }: { people: number }) {
  const t = await getTranslations("app.telas.settings");
  const nav = await getTranslations("app.nav");
  const screens: { href: string; Icon: LucideIcon; name: string; about: string }[] = [
    { href: "/app/account", Icon: UserRound, name: nav("account"), about: t("aboutAccount") },
    { href: "/app/team", Icon: Users, name: nav("team"), about: t("aboutTeam", { count: people }) },
    { href: "/app/connections", Icon: Plug, name: nav("connections"), about: t("aboutConnections") },
    { href: "/app/brand", Icon: Palette, name: nav("agencyBrand"), about: t("aboutBrand") },
  ];
  return (
    <section className="oml-card" aria-labelledby="set-elsewhere">
      <h2 id="set-elsewhere" className="oml-h2">
        {t("elsewhere")}
      </h2>
      <ul className="set-links">
        {screens.map(({ href, Icon, name, about }) => (
          <OpenOnly key={href} to={href}>
            <li>
              <Link href={href} className="set-link">
                <span className="set-link-icon">
                  <Icon size={20} aria-hidden="true" />
                </span>
                <span className="set-link-text">
                  <strong>{name}</strong>
                  <span>{about}</span>
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </Link>
            </li>
          </OpenOnly>
        ))}
      </ul>
    </section>
  );
}
