"use client";

import Link from "next/link";
import { dateFormatter } from "@/platform/i18n/dates";
import { docsHref } from "@/platform/public-site/links";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useActionState, useState, useTransition } from "react";

import { addWebhookAction, deleteWebhookAction, rotateWebhookSecretAction, saveWebhookAction, testWebhookAction, type WebhookActionResult } from "./actions";
import { EVENT_ATTR, WEBHOOK_EVENTS, WEBHOOK_KINDS, type WebhookEvent } from "./events";
import type { DeliveryView, EndpointView } from "./store";

type WebhookTexts = {
  addTitle: string;
  kind: string;
  kinds: Record<(typeof WEBHOOK_KINDS)[number], string>;
  name: string;
  namePlaceholder: string;
  url: string;
  urlHint: Record<(typeof WEBHOOK_KINDS)[number], string>;
  events: string;
  eventNames: Record<WebhookEvent, string>;
  add: string;
  adding: string;
  secretLabel: string;
  secretHint: string;
  listTitle: string;
  empty: string;
  active: string;
  paused: string;
  pause: string;
  resume: string;
  saveEvents: string;
  test: string;
  rotate: string;
  remove: string;
  confirmRemove: string;
  logTitle: string;
  logEmpty: string;
  when: string;
  event: string;
  status: string;
  attempts: string;
  answer: string;
  statusNames: Record<string, string>;
  nextTry: (when: string) => string;
  signatureTitle: string;
  signatureBody: string;
  automationLink: string;
};

type Row = EndpointView & { log: DeliveryView[] };

function useWebhookTexts(): WebhookTexts {
  const t = useTranslations("app.webhooks");
  return {
    addTitle: t("addTitle"),
    kind: t("kind"),
    kinds: Object.fromEntries(WEBHOOK_KINDS.map((kind) => [kind, t(`kinds.${kind}`)])) as WebhookTexts["kinds"],
    name: t("name"),
    namePlaceholder: t("namePlaceholder"),
    url: t("url"),
    urlHint: Object.fromEntries(WEBHOOK_KINDS.map((kind) => [kind, t(`urlHint.${kind}`)])) as WebhookTexts["urlHint"],
    events: t("events"),
    eventNames: Object.fromEntries(WEBHOOK_EVENTS.map((event) => [event, t(`eventNames.${event.replace(".", "_")}`)])) as WebhookTexts["eventNames"],
    add: t("add"),
    adding: t("adding"),
    secretLabel: t("secretLabel"),
    secretHint: t("secretHint"),
    listTitle: t("listTitle"),
    empty: t("empty"),
    active: t("active"),
    paused: t("paused"),
    pause: t("pause"),
    resume: t("resume"),
    saveEvents: t("saveEvents"),
    test: t("test"),
    rotate: t("rotate"),
    remove: t("remove"),
    confirmRemove: t("confirmRemove"),
    logTitle: t("logTitle"),
    logEmpty: t("logEmpty"),
    when: t("when"),
    event: t("event"),
    status: t("status"),
    attempts: t("attempts"),
    answer: t("answer"),
    statusNames: { delivered: t("statusNames.delivered"), pending: t("statusNames.pending"), failed: t("statusNames.failed") },
    nextTry: (when) => t("nextTry", { when }),
    signatureTitle: t("signatureTitle"),
    signatureBody: t("signatureBody"),
    automationLink: t("automationLink"),
  };
}

function SecretNotice({ secret, texts }: { secret: string; texts: WebhookTexts }) {
  return (
    <div className="oml-notice wh-secret" data-tone="ok" role="status">
      <span className="oml-h3">{texts.secretLabel}</span>
      <code className="oml-mono wh-secret-value">{secret}</code>
      <span className="oml-s">{texts.secretHint}</span>
    </div>
  );
}

function Endpoint({ row, texts, locale }: { row: Row; texts: WebhookTexts; locale: string }) {
  const router = useRouter();
  const [events, setEvents] = useState<WebhookEvent[]>(row.events);
  const [result, setResult] = useState<WebhookActionResult | null>(null);
  const [pending, start] = useTransition();
  const when = dateFormatter(locale, { dateStyle: "medium", timeStyle: "short" });
  const run = (action: () => Promise<WebhookActionResult>) =>
    start(async () => {
      setResult(await action());
      router.refresh();
    });
  return (
    <article className="oml-card wh-endpoint" data-kind={row.kind} data-active={row.active ? "yes" : "no"} aria-label={row.name || row.urlHint}>
      <div className="oml-row oml-sp">
        <span className="oml-col wh-title">
          <span className="oml-row wh-badges">
            <span className="oml-tag">{texts.kinds[row.kind]}</span>
            <span className={`oml-s ${row.active ? "oml-ok" : "oml-warn"}`}>{row.active ? texts.active : texts.paused}</span>
          </span>
          {row.name ? <span className="oml-h3">{row.name}</span> : null}
          <span className="oml-mono oml-s wh-url">{row.urlHint}</span>
        </span>
        <span className="oml-row wh-actions">
          <button type="button" className="oml-btn2 oml-sm" disabled={pending} onClick={() => run(() => testWebhookAction(row.id))}>
            {texts.test}
          </button>
          <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => run(() => saveWebhookAction(row.id, { active: !row.active }))}>
            {row.active ? texts.pause : texts.resume}
          </button>
          {row.kind === "webhook" ? (
            <button type="button" className="oml-btn3 oml-sm" disabled={pending} onClick={() => run(() => rotateWebhookSecretAction(row.id))}>
              {texts.rotate}
            </button>
          ) : null}
          <button
            type="button"
            className="oml-btn3 oml-sm oml-bad"
            disabled={pending}
            onClick={() => {
              if (window.confirm(texts.confirmRemove)) run(() => deleteWebhookAction(row.id));
            }}
          >
            {texts.remove}
          </button>
        </span>
      </div>
      {result ? (
        <p className={`oml-s ${result.ok ? "oml-ok" : "oml-bad"}`} role={result.ok ? "status" : "alert"}>
          {result.message}
        </p>
      ) : null}
      {result?.ok && result.secret ? <SecretNotice secret={result.secret} texts={texts} /> : null}
      <fieldset className="wh-events">
        <legend className="oml-s">{texts.events}</legend>
        {WEBHOOK_EVENTS.map((event) => (
          <label key={event} className="wh-check" data-event={EVENT_ATTR[event]}>
            <input type="checkbox" checked={events.includes(event)} disabled={pending} onChange={(change) => setEvents(change.target.checked ? WEBHOOK_EVENTS.filter((item) => item === event || events.includes(item)) : events.filter((item) => item !== event))} />
            <span>{texts.eventNames[event]}</span>
          </label>
        ))}
        <button type="button" className="oml-btn2 oml-sm wh-save" disabled={pending || !events.length || events.join() === row.events.join()} onClick={() => run(() => saveWebhookAction(row.id, { events }))}>
          {texts.saveEvents}
        </button>
      </fieldset>
      <details className="oml-fold oml-fold-line">
        <summary>{texts.logTitle}</summary>
        {row.log.length ? (
          <div className="oml-t-scroll" tabIndex={0}>
            <table className="oml-t oml-t-min-s">
              <thead>
                <tr>
                  <th scope="col">{texts.when}</th>
                  <th scope="col">{texts.event}</th>
                  <th scope="col">{texts.status}</th>
                  <th scope="col" className="oml-t-num">
                    {texts.attempts}
                  </th>
                  <th scope="col">{texts.answer}</th>
                </tr>
              </thead>
              <tbody>
                {row.log.map((delivery) => (
                  <tr key={delivery.id} data-status={delivery.status === "delivered" ? "delivered" : delivery.status === "failed" ? "failed" : "pending"}>
                    <td>{when.format(new Date(delivery.createdAt))}</td>
                    <td className="oml-mono">{delivery.event}</td>
                    <td>
                      {texts.statusNames[delivery.status] ?? delivery.status}
                      {delivery.nextAttemptAt ? <span className="oml-hint"> · {texts.nextTry(when.format(new Date(delivery.nextAttemptAt)))}</span> : null}
                    </td>
                    <td className="oml-t-num">{delivery.attempts}</td>
                    <td className="oml-mono oml-s">{delivery.responseCode ?? delivery.error ?? ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="oml-s">{texts.logEmpty}</p>
        )}
      </details>
    </article>
  );
}

export function WebhooksScreen({ rows, locale, canAdd }: { rows: Row[]; locale: string; canAdd: boolean }) {
  const texts = useWebhookTexts();
  const [kind, setKind] = useState<(typeof WEBHOOK_KINDS)[number]>("webhook");
  const [result, submit, pending] = useActionState(addWebhookAction, null);
  return (
    <>
      <section className="oml-card" aria-labelledby="wh-add">
        <h2 id="wh-add" className="oml-h2">
          {texts.addTitle}
        </h2>
        <form action={submit} className="oml-col wh-form">
          <div className="oml-g2">
            <label className="oml-lb">
              {texts.kind}
              <select className="oml-in" name="kind" value={kind} onChange={(event) => setKind(event.target.value === "slack" || event.target.value === "discord" ? event.target.value : "webhook")}>
                {WEBHOOK_KINDS.map((option) => (
                  <option key={option} value={option}>
                    {texts.kinds[option]}
                  </option>
                ))}
              </select>
            </label>
            <label className="oml-lb">
              {texts.name}
              <input className="oml-in" name="name" maxLength={60} placeholder={texts.namePlaceholder} autoComplete="off" />
            </label>
          </div>
          <label className="oml-lb">
            {texts.url}
            <input className="oml-in oml-mono" name="url" type="url" inputMode="url" required placeholder="https://" autoComplete="off" />
            <span className="oml-hint">{texts.urlHint[kind]}</span>
          </label>
          <fieldset className="wh-events">
            <legend className="oml-s">{texts.events}</legend>
            {WEBHOOK_EVENTS.map((event) => (
              <label key={event} className="wh-check" data-event={EVENT_ATTR[event]}>
                <input type="checkbox" name="events" value={event} defaultChecked />
                <span>{texts.eventNames[event]}</span>
              </label>
            ))}
          </fieldset>
          <div className="oml-row">
            <button type="submit" className="oml-btn" disabled={pending || !canAdd} aria-busy={pending}>
              {pending ? texts.adding : texts.add}
            </button>
          </div>
          {result ? (
            <p className={`oml-s ${result.ok ? "oml-ok" : "oml-bad"}`} role={result.ok ? "status" : "alert"}>
              {result.message}
            </p>
          ) : null}
          {result?.ok && result.secret ? <SecretNotice secret={result.secret} texts={texts} /> : null}
        </form>
        <details className="oml-fold oml-fold-line">
          <summary>{texts.signatureTitle}</summary>
          <p className="oml-s wh-signature">{texts.signatureBody}</p>
        </details>
        <p className="oml-s">
          <Link prefetch={false} href={docsHref("/docs/automation")}>{texts.automationLink}</Link>
        </p>
      </section>
      <section className="oml-col wh-list" aria-labelledby="wh-list">
        <h2 id="wh-list" className="oml-h2">
          {texts.listTitle}
        </h2>
        {rows.length ? rows.map((row) => <Endpoint key={row.id} row={row} texts={texts} locale={locale} />) : <p className="oml-s">{texts.empty}</p>}
      </section>
    </>
  );
}
