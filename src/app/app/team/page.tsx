import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { PageHeader } from "@/ui/app/page-header";
import { RemoveButton } from "@/features/settings/settings-form";
import { Avatar } from "@/ui/app/account-menu";
import { EditMember, InviteForm } from "@/features/team/forms";
import { routeGuard } from "@/features/team/guard";
import { screenTitle } from "@/demo/health";
import { readTeam } from "@/features/team/team";
import { currentScope } from "@/features/team/scope";
import { ROLES, asksClients } from "@/features/team/roles";

import { updateMemberAction, inviteAction, removeMemberAction, revokeInviteAction } from "@/features/team/actions";

import "@/ui/styles/settings.css";
import "@/features/team/team.css";
import { dateFormatter } from "@/platform/i18n/dates";
import { ProtectedEmailText } from "@/features/site/protected-email";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app.titles");
  return { title: { absolute: screenTitle(t("team")) } };
}

export default async function TeamPage() {
  const lockout = await routeGuard("/app/team");
  if (lockout) return lockout;
  const e = await currentScope();
  if (!e) return null;
  const [{ membros, invites, clients }, t, locale] = await Promise.all([readTeam(e.accountId), getTranslations("app.equipe"), getLocale()]);
  const data = dateFormatter(locale, { day: "numeric", month: "short" });
  const clientName = new Map(clients.map((c) => [c.id, c.name]));
  const clientsSummary = (ids: string[]) => {
    const names = ids.map((id) => clientName.get(id)).filter((n): n is string => !!n);
    if (!names.length) return t("clientsZero");
    return names.length <= 2 ? names.join(", ") : t("clientsMany", { a: names[0], n: names.length - 1 });
  };
  const openItems = invites.filter((c) => c.estado !== "aceito");

  return (
    <div className="oml-page oml-settings">
      <PageHeader title={t("title")} lede={t("lede")} />

      <section className="oml-card" aria-labelledby="eq-membros">
        <div className="oml-row oml-sp">
          <h2 id="eq-membros" className="oml-h2">
            {t("membersTitle")}
          </h2>
          <span className="oml-s">{t("membersCount", { n: membros.length })}</span>
        </div>
        <ul className="eq-list" data-team="members">
          {membros.map((m) => (
            <li key={m.id} className="oml-li eq-member">
              <Avatar u={{ name: m.name, email: m.email, photo: m.foto }} size={40} />
              <span className="oml-col eq-who">
                <span className="eq-strong">
                  {m.name} {m.id === e.userId ? <span className="oml-tag">{t("you")}</span> : null}
                </span>
                <ProtectedEmailText className="oml-s eq-email" address={m.email} />
              </span>
              <span className="oml-col eq-role">
                <span data-role={m.papel}>{t(`role.${m.papel}`)}</span>
                <span className="oml-s">{asksClients(m.papel) ? clientsSummary(m.perfis) : t("clientsAllShort")}</span>
              </span>
              {m.id === e.userId ? null : (
                <details className="eq-edit">
                  <summary className="oml-btn2 oml-sm">{t("edit")}</summary>
                  <div className="eq-edit-body">
                    <EditMember acao={updateMemberAction} alvo={m.id} papel={m.papel} perfis={m.perfis} clients={clients} />
                    <RemoveButton action={removeMemberAction.bind(null, m.id)} name={m.name.split(" ")[0] ?? m.name} />
                  </div>
                </details>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="oml-card" aria-labelledby="eq-convidar">
        <div className="oml-col st-title">
          <h2 id="eq-convidar" className="oml-h2">
            {t("inviteTitle")}
          </h2>
          <p className="oml-s">{t("inviteHint")}</p>
        </div>
        <InviteForm acao={inviteAction} clients={clients} />
        <details className="oml-fold oml-fold-line">
          <summary>{t("rolesTitle")}</summary>
          <dl className="eq-roles">
            {ROLES.map((p) => (
              <div key={p} className="eq-role-def">
                <dt className="eq-strong">{t(`role.${p}`)}</dt>
                <dd className="oml-s">{t(`roleHint.${p}`)}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>

      {openItems.length ? (
        <section className="oml-card" aria-labelledby="eq-convites">
          <h2 id="eq-convites" className="oml-h2">
            {t("pendingTitle")}
          </h2>
          <div className="oml-t-scroll" role="region" tabIndex={0} aria-labelledby="eq-convites">
            <table className="oml-t" data-team="invites">
              <thead>
                <tr>
                  <th scope="col">{t("colEmail")}</th>
                  <th scope="col">{t("colRole")}</th>
                  <th scope="col">{t("colClients")}</th>
                  <th scope="col">{t("colStatus")}</th>
                  <th scope="col">
                    <span className="cx-only-reader">{t("colActions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {openItems.map((c) => (
                  <tr key={c.id}>
                    <td className="eq-strong">
                      <ProtectedEmailText address={c.email} />
                    </td>
                    <td>{t(`role.${c.papel}`)}</td>
                    <td className="oml-s">{asksClients(c.papel) ? clientsSummary(c.perfis) : t("clientsAllShort")}</td>
                    <td className="oml-s">{c.estado === "vencido" ? t("expired") : t("expires", { when: data.format(c.expiresAt) })}</td>
                    <td>
                      <form action={revokeInviteAction.bind(null, c.id)}>
                        <button type="submit" className="oml-btn3 oml-sm">
                          {t("revoke")}
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
