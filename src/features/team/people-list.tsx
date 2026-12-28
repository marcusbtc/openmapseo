"use client";

import { Mail } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode } from "react";

import { ProtectedEmailText } from "@/features/site/protected-email";
import { Avatar } from "@/features/shell/account-menu";

import { RoleIcon } from "./role-icon";
import { asksClients, type TeamRole } from "@/platform/auth/roles";
import { useWork } from "@/ui/state/use-work";
import type { ClientView, InviteRow, MemberView } from "./view";

function Row({ avatar, title, detail, role, clients, children }: { avatar: ReactNode; title: ReactNode; detail: ReactNode; role: TeamRole; clients: string; children: ReactNode }) {
  const t = useTranslations("app.equipe");
  return (
    <li className="team-person">
      {avatar}
      <div className="team-person-who">
        <span className="team-person-name">{title}</span>
        <span className="oml-s">{detail}</span>
      </div>
      <div className="team-person-role">
        <span className="team-role-name">
          <RoleIcon role={role} size={16} />
          {t(`role.${role}`)}
        </span>
        <span className="oml-s">{clients}</span>
      </div>
      <div className="team-person-actions">{children}</div>
    </li>
  );
}

export function PeopleList({ me, members, invites, clients, resending, onEdit, onResend, revoke }: { me: string; members: MemberView[]; invites: InviteRow[]; clients: ClientView[]; resending: string | null; onEdit: (id: string) => void; onResend: (id: string) => void; revoke: (id: string) => Promise<void> }) {
  const t = useTranslations("app.equipe");
  const [cancelling, startCancelling] = useWork();
  const names = new Map(clients.map((c) => [c.id, c.name]));
  const summary = (role: TeamRole, ids: string[]) => {
    if (!asksClients(role)) return t("clientsAllShort");
    const own = ids.flatMap((id) => names.get(id) ?? []);
    if (!own.length) return t("clientsZero");
    return own.length <= 2 ? own.join(", ") : t("clientsMany", { a: own[0]!, n: own.length - 1 });
  };
  return (
    <section className="oml-card oml-compact" aria-labelledby="team-people">
      <h2 id="team-people" className="oml-h2">
        {t("membersTitle")}
      </h2>
      <ul className="team-people" data-team="members">
        {members.map((m) => (
          <Row
            key={m.id}
            avatar={<Avatar u={{ name: m.name, email: m.email, photo: m.photo }} size={40} />}
            title={
              <>
                {m.name}
                {m.id === me ? <span className="oml-chip">{t("you")}</span> : null}
              </>
            }
            detail={<ProtectedEmailText address={m.email} />}
            role={m.role}
            clients={summary(m.role, m.clientIds)}
          >
            {m.id === me ? null : (
              <button type="button" className="oml-btn2 oml-sm" onClick={() => onEdit(m.id)} aria-label={t("editName", { name: m.name })}>
                {t("edit")}
              </button>
            )}
          </Row>
        ))}
        {invites.map((i) => (
          <Row
            key={i.id}
            avatar={
              <span className="team-invited">
                <Mail size={20} aria-hidden="true" />
              </span>
            }
            title={<ProtectedEmailText address={i.email} />}
            detail={i.expired ? <span className="oml-warn">{t("expired")}</span> : t("expires", { when: i.until })}
            role={i.role}
            clients={summary(i.role, i.clientIds)}
          >
            <button type="button" className="oml-btn3 oml-sm" disabled={cancelling} onClick={() => startCancelling(() => revoke(i.id))} aria-label={t("revokeEmail", { email: i.email })}>
              {t("revoke")}
            </button>
            <button type="button" className="oml-btn2 oml-sm" disabled={resending !== null} onClick={() => onResend(i.id)} aria-label={t("resendEmail", { email: i.email })}>
              {resending === i.id ? t("sending") : t("resend")}
            </button>
          </Row>
        ))}
      </ul>
    </section>
  );
}
