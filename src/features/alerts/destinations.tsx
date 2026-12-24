"use client";

import { Mail } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useActionState, useState, useTransition, type ReactNode } from "react";

import { saveEmailAction, testAlertsAction } from "@/features/alerts/actions";
import { SettingsForm } from "@/features/settings/settings-form";
import { testWebhookAction, type WebhookActionResult } from "@/features/webhooks/actions";
import type { WebhookKind } from "@/features/webhooks/events";
import { KIND_ICONS, KIND_ORDER } from "@/features/webhooks/kinds";

export type EmailView = { ready: boolean; enabled: boolean; to: string; recipients: string[]; price: number };
export type HookView = { id: string; kind: WebhookKind; name: string; urlHint: string; active: boolean; last: { status: "delivered" | "pending" | "failed"; when: string; code: number | null } | null };

const WEBHOOKS_ROUTE = "/app/alerts/webhooks";

type Result = { ok: boolean; message: string } | null;
type State = { tone: "ok" | "warn" | undefined; text: string };

function Row({ icon, name, state, detail, note, actions, result, children }: { icon: ReactNode; name: string; state: State; detail: string; note: ReactNode; actions: ReactNode; result: Result; children?: ReactNode }) {
  return (
    <li className="al-dest">
      <span className="al-icon" aria-hidden="true">
        {icon}
      </span>
      <div className="al-dest-text">
        <p className="al-dest-name">
          <span className="oml-h3">{name}</span>
          <span className="oml-chip" data-tone={state.tone}>
            {state.text}
          </span>
        </p>
        <p className="oml-s al-address">{detail}</p>
        <p className="oml-s">{note}</p>
      </div>
      <div className="al-dest-actions">{actions}</div>
      {result ? (
        <p className={`oml-s al-dest-result ${result.ok ? "oml-ok" : "oml-bad"}`} role={result.ok ? "status" : "alert"}>
          {result.message}
        </p>
      ) : null}
      {children}
    </li>
  );
}

function EmailRow({ email }: { email: EmailView }) {
  const t = useTranslations("app.alerts");
  const [editing, setEditing] = useState(false);
  const [result, test, pending] = useActionState(testAlertsAction, null);
  const on = email.ready && email.enabled;
  const state: State = !email.ready ? { tone: "warn", text: t("notSetUp") } : email.enabled ? { tone: "ok", text: t("on") } : { tone: undefined, text: t("off") };
  const detail = !email.ready ? t("emailOff") : email.recipients.length ? email.recipients.join(", ") : t("noRecipients");
  return (
    <Row
      icon={<Mail size={16} strokeWidth={1.8} />}
      name={t("channel.email")}
      state={state}
      detail={detail}
      note={email.price ? t("emailPrice", { n: email.price }) : t("emailFree")}
      result={result}
      actions={
        email.ready ? (
          <>
            <form action={test}>
              <button type="submit" className="oml-btn2 oml-sm" disabled={pending || !on || !email.recipients.length} aria-busy={pending}>
                {pending ? t("sending") : email.price ? t("sendTestPrice", { n: email.price }) : t("sendTest")}
              </button>
            </form>
            <button type="button" className="oml-btn3 oml-sm" aria-expanded={editing} aria-controls="al-email-form" onClick={() => setEditing(!editing)}>
              {editing ? t("close") : t("edit")}
            </button>
          </>
        ) : null
      }
    >
      {email.ready && editing ? (
        <div id="al-email-form" className="al-dest-form">
          <SettingsForm action={saveEmailAction} button={t("saveEmail")} secondary>
            <label className="al-check">
              <input type="checkbox" name="emailEnabled" defaultChecked={email.enabled} />
              <span>{t("emailEnabled")}</span>
            </label>
            <label className="oml-lb">
              {t("emailTo")}
              <input className="oml-in" name="emailTo" type="text" inputMode="email" defaultValue={email.to} autoComplete="off" />
              <span className="oml-hint">{t("emailToHint")}</span>
            </label>
          </SettingsForm>
        </div>
      ) : null}
    </Row>
  );
}

function HookRow({ hook }: { hook: HookView }) {
  const t = useTranslations("app.alerts");
  const kinds = useTranslations("app.webhooks.kinds");
  const [result, setResult] = useState<WebhookActionResult | null>(null);
  const [pending, start] = useTransition();
  const Icon = KIND_ICONS[hook.kind];
  const last = !hook.last ? t("neverSent") : hook.last.status === "delivered" ? t("lastDelivered", { when: hook.last.when }) : t("lastFailed", { when: hook.last.when, code: hook.last.code ?? 0 });
  return (
    <Row
      icon={<Icon size={16} strokeWidth={1.8} />}
      name={hook.name || kinds(hook.kind)}
      state={hook.active ? { tone: "ok", text: t("on") } : { tone: undefined, text: t("paused") }}
      detail={hook.urlHint}
      note={<span className={hook.last && hook.last.status !== "delivered" ? "oml-bad" : undefined}>{last}</span>}
      result={result}
      actions={
        <>
          <button type="button" className="oml-btn2 oml-sm" disabled={pending} aria-busy={pending} onClick={() => start(async () => setResult(await testWebhookAction(hook.id)))}>
            {pending ? t("sending") : t("sendTest")}
          </button>
          <Link href={`${WEBHOOKS_ROUTE}#wh-${hook.id}`} className="oml-btn3 oml-sm">
            {t("edit")}
          </Link>
        </>
      }
    />
  );
}

export function Destinations({ email, hooks, canAdd }: { email: EmailView; hooks: HookView[]; canAdd: boolean }) {
  const t = useTranslations("app.alerts");
  const kinds = useTranslations("app.webhooks.kinds");
  return (
    <section className="oml-card" aria-labelledby="al-destinations">
      <h2 id="al-destinations" className="oml-h2">
        {t("destinations")}
      </h2>
      <ul className="st-list">
        <EmailRow email={email} />
        {hooks.map((hook) => (
          <HookRow key={hook.id} hook={hook} />
        ))}
      </ul>
      {canAdd ? (
        <div className="al-connect">
          <p className="oml-s">{email.price ? t("connectFree") : t("connect")}</p>
          <div className="oml-row">
            {KIND_ORDER.map((kind) => {
              const Icon = KIND_ICONS[kind];
              return (
                <Link key={kind} href={`${WEBHOOKS_ROUTE}?kind=${kind}`} className="oml-btn2 oml-sm">
                  <Icon size={14} strokeWidth={1.8} aria-hidden="true" />
                  {kinds(kind)}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}
    </section>
  );
}
