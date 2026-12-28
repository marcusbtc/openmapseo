"use client";

import { ArrowRight, UserPlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { PageHeader } from "@/ui/app/page-header";

import type { TeamResult } from "./actions";
import { AccessMapView } from "./access-map-view";
import { EditDialog, InviteDialog, type FormAction } from "./forms";
import { PeopleList } from "./people-list";
import { RoleIcon } from "./role-icon";
import { asksClients, ROLES, type TeamRole } from "@/platform/auth/roles";
import { firstName, nextStep, type ClientView, type InviteRow, type MemberView } from "./view";

type Actions = {
  invite: FormAction;
  update: FormAction;
  remove: (id: string) => Promise<void>;
  revoke: (id: string) => Promise<void>;
  resend: (id: string) => Promise<TeamResult>;
};
type Open = { kind: "invite"; role: TeamRole } | { kind: "edit"; id: string } | null;

function InviteLink({ link }: { link: string }) {
  const t = useTranslations("app.equipe");
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(link).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  return (
    <span className="team-link">
      <input className="oml-in oml-in-s" readOnly value={link} aria-label={t("inviteLink")} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="oml-btn2" onClick={copy} aria-live="polite">
        {copied ? t("copied") : t("copy")}
      </button>
    </span>
  );
}

function Outcome({ result }: { result: NonNullable<TeamResult> }) {
  const tone = !result.ok ? "bad" : result.link && !result.emailed ? "warn" : "ok";
  return (
    <div className="oml-notice team-outcome" data-tone={tone} role={result.ok ? "status" : "alert"}>
      <span>{result.message}</span>
      {result.link ? <InviteLink key={result.link} link={result.link} /> : null}
    </div>
  );
}

function RoleCards({ onPick }: { onPick: (role: TeamRole) => void }) {
  const t = useTranslations("app.equipe");
  return (
    <ul className="team-invite-roles">
      {ROLES.filter((role) => role !== "dono").map((role) => (
        <li key={role}>
          <button type="button" className="oml-tile team-invite-role" data-role={role} onClick={() => onPick(role)}>
            <span className="team-invite-icon">
              <RoleIcon role={role} size={20} />
            </span>
            <strong>{t(`role.${role}`)}</strong>
            <span className="oml-s">{t(`roleHint.${role}`)}</span>
            <span className="team-invite-go">
              {t("inviteShort")}
              <ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function RoleCounts({ members }: { members: MemberView[] }) {
  const t = useTranslations("app.equipe");
  const counts = ROLES.map((role) => ({ role, n: members.filter((m) => m.role === role).length })).filter((c) => c.n);
  return (
    <div className="team-counts">
      <span className="team-bar" aria-hidden="true">
        {counts.map((c) => (
          <i key={c.role} data-role={c.role} style={{ flexGrow: c.n }} />
        ))}
      </span>
      <ul>
        {counts.map((c) => (
          <li key={c.role} data-role={c.role}>
            {t.rich("roleCount", { n: c.n, role: c.role, b: (text) => <strong>{text}</strong> })}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TeamScreen({ me, members, invites, clients, actions }: { me: string; members: MemberView[]; invites: InviteRow[]; clients: ClientView[]; actions: Actions }) {
  const t = useTranslations("app.equipe");
  const [open, setOpen] = useState<Open>(null);
  const [outcome, setOutcome] = useState<TeamResult>(null);
  const [resending, setResending] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const solo = members.length === 1;
  const step = nextStep(members.filter((m) => asksClients(m.role)), invites, clients);
  const editing = open?.kind === "edit" ? members.find((m) => m.id === open.id) : undefined;
  const show = (next: Open) => {
    setOutcome(null);
    setOpen(next);
  };
  const openInvite = (role: TeamRole) => show({ kind: "invite", role });
  const openMember = (id: string) => show({ kind: "edit", id });
  const done = (result: TeamResult) => {
    setOutcome(result);
    setOpen(null);
  };
  const resend = (id: string) => {
    setResending(id);
    startTransition(async () => {
      setOutcome(await actions.resend(id));
      setResending(null);
    });
  };
  const revoke = async (id: string) => {
    await actions.revoke(id);
    setOutcome(null);
  };
  const inviteButton = (
    <button type="button" className="oml-btn" onClick={() => openInvite("analista")}>
      <UserPlus size={16} strokeWidth={1.75} aria-hidden="true" />
      {t("inviteTitle")}
    </button>
  );

  return (
    <div className="oml-page oml-settings">
      <PageHeader title={t("title")} lede={t("lede")}>
        {solo ? null : inviteButton}
      </PageHeader>
      {outcome ? <Outcome result={outcome} /> : null}

      <section className="oml-hero oml-hero-wide team-hero" aria-label={t("heroLabel")}>
        <div className="oml-hero-panel team-hero-text">
          {solo ? (
            <>
              <h2 className="team-hero-pitch">{t("soloTitle")}</h2>
              <p className="team-hero-verdict">{t("soloText")}</p>
              <div className="team-hero-foot">{inviteButton}</div>
            </>
          ) : (
            <>
              <h2 className="team-hero-label">{t("heroLabel")}</h2>
              <p className="team-hero-number">{t.rich("heroPeople", { n: members.length, b: (text) => <strong>{text}</strong> })}</p>
              {clients.length ? <p className="team-hero-verdict">{t("heroClients", { n: clients.length })}</p> : null}
              <RoleCounts members={members} />
              {step ? (
                <div className="team-hero-foot">
                  <p className="team-hero-step">
                    {step.kind === "noClients" ? t("stepNoClients", { name: firstName(step.member.name) }) : step.kind === "expired" ? t("stepExpired", { email: step.invite.email }) : t("stepWaiting", { n: step.count })}
                  </p>
                  {step.kind === "noClients" ? (
                    <button type="button" className="oml-btn2" onClick={() => openMember(step.member.id)}>
                      {t("pickClients")}
                    </button>
                  ) : step.kind === "expired" ? (
                    <button type="button" className="oml-btn2" disabled={resending !== null} onClick={() => resend(step.invite.id)}>
                      {resending === step.invite.id ? t("sending") : t("resend")}
                    </button>
                  ) : null}
                </div>
              ) : null}
            </>
          )}
        </div>
        <div className="team-stage">{solo ? <RoleCards onPick={openInvite} /> : <AccessMapView members={members} clients={clients} onOpen={openMember} />}</div>
      </section>

      {solo && !invites.length ? null : <PeopleList me={me} members={members} invites={invites} clients={clients} resending={resending} onEdit={openMember} onResend={resend} revoke={revoke} />}

      {open?.kind === "invite" ? <InviteDialog action={actions.invite} clients={clients} role={open.role} onDone={done} onClose={() => setOpen(null)} /> : null}
      {editing ? <EditDialog key={editing.id} action={actions.update} remove={() => actions.remove(editing.id)} member={editing} clients={clients} onDone={done} onClose={() => setOpen(null)} /> : null}
    </div>
  );
}
