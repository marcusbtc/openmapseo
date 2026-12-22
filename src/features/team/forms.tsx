"use client";

import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";

import type { TeamResult } from "@/features/team/actions";
import { asksClients, ROLES, type TeamRole } from "@/features/team/roles";

type Client = { id: string; name: string; city: string | null };
type Action = (p: TeamResult, f: FormData) => Promise<TeamResult>;

function Send({ rotulo, secondary = false }: { rotulo: string; secondary?: boolean }) {
  const { pending } = useFormStatus();
  const t = useTranslations("app.equipe");
  return (
    <button type="submit" className={secondary ? "oml-btn2" : "oml-btn"} disabled={pending}>
      {pending ? t("saving") : rotulo}
    </button>
  );
}

function Notice({ r }: { r: TeamResult }) {
  const t = useTranslations("app.equipe");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  if (!r) return null;
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(r?.link ?? "");
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="oml-col eq-notice">
      <p role={r.ok ? "status" : "alert"} className={`oml-s ${r.ok ? "oml-ok" : "oml-bad"}`}>
        {r.mensagem}
      </p>
      {r.link ? (
        <div className="oml-row eq-link">
          <input className="oml-in oml-in-s eq-link-input" readOnly value={r.link} aria-label={t("inviteLink")} onFocus={(e) => e.currentTarget.select()} />
          <button
            type="button"
            className="oml-btn2 oml-sm"
            onClick={() => {
              void copyLink();
            }}
          >
            {copied ? t("copied") : t("copy")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function RoleAndClients({ clients, initialRole, markedItems }: { clients: Client[]; initialRole: TeamRole; markedItems: readonly string[] }) {
  const t = useTranslations("app.equipe");
  const [role, setRole] = useState<TeamRole>(initialRole);
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const visible = term ? clients.filter((c) => `${c.name} ${c.city ?? ""}`.toLowerCase().includes(term)) : clients;
  return (
    <>
      <label className="oml-lb">
        {t("roleLabel")}
        <select name="papel" className="oml-in" value={role} onChange={(e) => setRole(e.target.value as TeamRole)}>
          {ROLES.map((p) => (
            <option key={p} value={p}>
              {t(`role.${p}`)}
            </option>
          ))}
        </select>
        <span className="oml-hint">{t(`roleHint.${role}`)}</span>
      </label>
      {asksClients(role) ? (
        <fieldset className="eq-clients">
          <legend className="oml-lb">{t("clientsLabel")}</legend>
          {clients.length === 0 ? (
            <p className="oml-s">{t("clientsNone")}</p>
          ) : (
            <>
              {clients.length > 8 ? (
                <input className="oml-in" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("clientsSearch")} aria-label={t("clientsSearch")} />
              ) : null}
              <div className="eq-clients-list">
                {clients.map((c) => (
                  <label key={c.id} className="eq-client" hidden={!visible.includes(c)}>
                    <input type="checkbox" name="perfis" value={c.id} defaultChecked={markedItems.includes(c.id)} />
                    <span>{c.name}</span>
                    {c.city ? <span className="oml-s eq-client-city">{c.city}</span> : null}
                  </label>
                ))}
              </div>
            </>
          )}
        </fieldset>
      ) : (
        <p className="oml-s">{t("clientsAll")}</p>
      )}
    </>
  );
}

export function InviteForm({ acao, clients }: { acao: Action; clients: Client[] }) {
  const t = useTranslations("app.equipe");
  const ref = useRef<HTMLFormElement>(null);
  const [r, send] = useActionState(async (p: TeamResult, f: FormData) => {
    const res = await acao(p, f);
    if (res?.ok) ref.current?.reset();
    return res;
  }, null);
  return (
    <form ref={ref} action={send} className="oml-col eq-form" data-team="invite">
      <label className="oml-lb">
        {t("emailLabel")}
        <input className="oml-in" type="email" name="email" required maxLength={200} autoComplete="off" placeholder={t("emailPlaceholder")} />
      </label>
      <RoleAndClients clients={clients} initialRole="analista" markedItems={[]} />
      <div className="oml-row">
        <Send rotulo={t("invite")} />
      </div>
      <Notice r={r} />
    </form>
  );
}

export function EditMember({ acao, alvo, papel, perfis, clients }: { acao: Action; alvo: string; papel: TeamRole; perfis: string[]; clients: Client[] }) {
  const t = useTranslations("app.equipe");
  const [r, send] = useActionState(acao, null);
  return (
    <form action={send} className="oml-col eq-form">
      <input type="hidden" name="alvo" value={alvo} />
      <RoleAndClients clients={clients} initialRole={papel} markedItems={perfis} />
      <div className="oml-row">
        <Send rotulo={t("save")} secondary />
      </div>
      <Notice r={r} />
    </form>
  );
}
