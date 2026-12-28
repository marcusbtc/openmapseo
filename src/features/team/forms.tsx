"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent, type ReactNode } from "react";

import { RemoveButton } from "@/features/settings/settings-form";
import type { TeamResult } from "@/features/team/actions";
import { asksClients, ROLES, type TeamRole } from "@/platform/auth/roles";
import { ProtectedEmailText } from "@/features/site/protected-email";
import Link from "@/ui/app/link";
import { useWork } from "@/ui/state/use-work";

import { TeamDialog } from "./dialog";
import { RoleIcon } from "./role-icon";
import { firstName, type ClientView, type MemberView } from "./view";

export type FormAction = (previous: TeamResult, form: FormData) => Promise<TeamResult>;

const SEARCH_FROM = 8;

function ClientPicker({ clients, initial }: { clients: ClientView[]; initial: readonly string[] }) {
  const t = useTranslations("app.equipe");
  const [picked, setPicked] = useState(() => new Set(initial.filter((id) => clients.some((c) => c.id === id))));
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const visible = clients.filter((c) => !term || `${c.name} ${c.city ?? ""}`.toLowerCase().includes(term));
  const allPicked = visible.length > 0 && visible.every((c) => picked.has(c.id));
  const change = (ids: string[], on: boolean) =>
    setPicked((current) => {
      const next = new Set(current);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  if (!clients.length) {
    return (
      <p className="oml-notice">
        <span>
          {t("clientsNone")} <Link href="/app/connections">{t("openConnections")}</Link>
        </span>
      </p>
    );
  }
  return (
    <fieldset className="team-clients">
      <legend className="oml-lb">{t("clientsLabel")}</legend>
      <div className="oml-row oml-sp">
        <span className="oml-s" aria-live="polite">
          {t("clientsPicked", { n: picked.size, total: clients.length })}
        </span>
        <button type="button" className="oml-btn3 oml-sm" disabled={!visible.length} onClick={() => change(visible.map((c) => c.id), !allPicked)}>
          {allPicked ? t("clientsClear") : t("clientsPickAll")}
        </button>
      </div>
      {clients.length > SEARCH_FROM ? (
        <input className="oml-in" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("clientsSearch")} aria-label={t("clientsSearch")} />
      ) : null}
      <div className="team-clients-list">
        {clients.map((c) => (
          <label key={c.id} className="team-client" hidden={!visible.includes(c)}>
            <input type="checkbox" name="perfis" value={c.id} checked={picked.has(c.id)} onChange={(e) => change([c.id], e.target.checked)} />
            <span className="team-client-name">{c.name}</span>
            {c.city ? <span className="oml-s">{c.city}</span> : null}
          </label>
        ))}
        {visible.length ? null : <p className="oml-empty oml-inline">{t("clientsNotFound")}</p>}
      </div>
    </fieldset>
  );
}

function RoleAndClients({ clients, initialRole, initialClients }: { clients: ClientView[]; initialRole: TeamRole; initialClients: readonly string[] }) {
  const t = useTranslations("app.equipe");
  const [role, setRole] = useState<TeamRole>(initialRole);
  return (
    <>
      <fieldset className="team-roles">
        <legend className="oml-lb">{t("roleLabel")}</legend>
        {ROLES.map((option) => (
          <label key={option} className="oml-tile oml-choice team-role-option">
            <input type="radio" name="papel" value={option} checked={role === option} onChange={() => setRole(option)} />
            <span className="team-role-name">
              <RoleIcon role={option} size={16} />
              {t(`role.${option}`)}
            </span>
            <span className="oml-s">{t(`roleHint.${option}`)}</span>
          </label>
        ))}
      </fieldset>
      {asksClients(role) ? <ClientPicker clients={clients} initial={initialClients} /> : null}
    </>
  );
}

function TeamForm({ action, submitLabel, onDone, children }: { action: FormAction; submitLabel: string; onDone: (result: TeamResult) => void; children: ReactNode }) {
  const t = useTranslations("app.equipe");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useWork();
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(async () => {
      const result = await action(null, form);
      if (result?.ok) onDone(result);
      else setError(result?.message ?? t("errGeneric"));
    });
  }
  return (
    <form onSubmit={submit} className="oml-col team-form">
      {children}
      {error ? (
        <p role="alert" className="oml-notice" data-tone="bad">
          {error}
        </p>
      ) : null}
      <div className="team-form-foot">
        <button type="submit" className="oml-btn" disabled={pending}>
          {pending ? t("saving") : submitLabel}
        </button>
      </div>
    </form>
  );
}

export function InviteDialog({ action, clients, role, onDone, onClose }: { action: FormAction; clients: ClientView[]; role: TeamRole; onDone: (result: TeamResult) => void; onClose: () => void }) {
  const t = useTranslations("app.equipe");
  return (
    <TeamDialog title={t("inviteTitle")} lede={t("inviteHint")} onClose={onClose}>
      <TeamForm action={action} submitLabel={t("invite")} onDone={onDone}>
        <label className="oml-lb">
          {t("emailLabel")}
          <input className="oml-in" type="email" name="email" required maxLength={200} autoComplete="off" placeholder={t("emailPlaceholder")} autoFocus />
        </label>
        <RoleAndClients clients={clients} initialRole={role} initialClients={[]} />
      </TeamForm>
    </TeamDialog>
  );
}

export function EditDialog({ action, remove, member, clients, onDone, onClose }: { action: FormAction; remove: () => Promise<void>; member: MemberView; clients: ClientView[]; onDone: (result: TeamResult) => void; onClose: () => void }) {
  const t = useTranslations("app.equipe");
  return (
    <TeamDialog title={member.name} lede={<ProtectedEmailText address={member.email} />} onClose={onClose}>
      <TeamForm action={action} submitLabel={t("save")} onDone={onDone}>
        <input type="hidden" name="alvo" value={member.id} />
        <RoleAndClients clients={clients} initialRole={member.role} initialClients={member.clientIds} />
      </TeamForm>
      <div className="team-remove">
        {member.keyCount > 0 && !asksClients(member.role) ? <p className="oml-s">{t("keysStop", { name: firstName(member.name), n: member.keyCount })}</p> : null}
        <RemoveButton action={remove} name={firstName(member.name)} />
      </div>
    </TeamDialog>
  );
}
