import { Check, Minus } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { can, type Permission, type TeamRole } from "@/platform/auth/roles";

const ABILITIES = [
  { key: "write", permission: "escrever" },
  { key: "clients", permission: "verTodos" },
  { key: "manage", permission: "gerirConta" },
  { key: "team", permission: "gerirEquipe" },
] as const satisfies ReadonlyArray<{ key: string; permission: Permission }>;

export async function AccessPanel({ role, unlimited }: { role: TeamRole; unlimited: boolean }) {
  const [t, team] = await Promise.all([getTranslations("app.telas.account.access"), getTranslations("app.equipe")]);
  return (
    <section className="ma-panel" aria-labelledby="ma-access">
      <div>
        <h2 id="ma-access" className="ma-panel-label">
          {t("title")}
        </h2>
        <p className="ma-role">{team(`role.${role}`)}</p>
        {unlimited ? <p className="oml-s">{t("unlimited")}</p> : null}
      </div>
      <ul className="ma-abilities">
        {ABILITIES.map(({ key, permission }) => {
          const allowed = can(role, permission);
          return (
            <li key={key} data-allowed={allowed}>
              {allowed ? <Check size={16} strokeWidth={2.4} aria-hidden="true" /> : <Minus size={16} strokeWidth={2.4} aria-hidden="true" />}
              <span>
                {allowed ? null : <span className="cx-only-reader">{t("notAllowed")} </span>}
                {t(key)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
