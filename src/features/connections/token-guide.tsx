"use client";

import { ArrowUpRight, Check, LoaderCircle, RefreshCw, ShieldCheck, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState, useTransition } from "react";

import { BrandLogo, NETWORK_BRANDS } from "@/features/connections/brands";
import { networkCatalog, type CredentialField, type ConnectableNetwork } from "@/features/connections/catalog";
import type { Translate } from "@/platform/i18n/translator";
import type { ConnectionResult, ConnectionSummary, ConnectionTestResult } from "@/features/connections/accounts";
import { dateFormatter } from "@/platform/i18n/dates";

const DAY_MS = 86_400_000;
const EXPIRY_WARNING_DAYS = 7;

const formatDate = (locale: string, iso: string) =>
  dateFormatter(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));

export type TokenHealth = "off" | "ok" | "expiring" | "broken";

export function tokenStatus(connection: ConnectionSummary | null, now: number, t: Translate, locale: string): { health: TokenHealth; text: string } {
  if (!connection) return { health: "off", text: t("notConnected") };
  if (!connection.verifiedAt) return { health: "broken", text: t("dropped") };
  if (!connection.expiresAt) return { health: "ok", text: connection.renewsItself ? t("connectedRenews") : t("connected") };
  const daysLeft = Math.ceil((new Date(connection.expiresAt).getTime() - now) / DAY_MS);
  if (daysLeft <= 0) return { health: "broken", text: t("expired") };
  if (connection.renewsItself) return { health: "ok", text: t("connectedRenews") };
  if (daysLeft <= EXPIRY_WARNING_DAYS) return { health: "expiring", text: t("expiresIn", { days: daysLeft }) };
  return { health: "ok", text: t("connectedUntil", { date: formatDate(locale, connection.expiresAt) }) };
}

export const HEALTH_STATE_ATTR: Record<TokenHealth, string> = { off: "off", ok: "ok", expiring: "expiring", broken: "broken" };

function GuideMedia({ src, caption, stepNumber }: { src?: string; caption?: string; stepNumber: number }) {
  const t = useTranslations("app.guiaToken");
  if (!src) return null;
  const label = caption ?? t("step", { n: stepNumber });
  return (
    <figure className="cx-guide-figure">
      {/\.(mp4|webm)$/i.test(src) ? (
        <video className="cx-guide-media" src={src} controls muted playsInline preload="metadata" aria-label={label} />
      ) : (
        <a href={src} target="_blank" rel="noopener noreferrer" className="cx-guide-media-link" aria-label={t("fullScreenshot", { text: label })}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="cx-guide-media" src={src} alt="" loading="lazy" decoding="async" width={1600} height={1067} />
        </a>
      )}
      <figcaption className="cx-guide-caption">{label}</figcaption>
    </figure>
  );
}

type TokenGuideProps = {
  network: ConnectableNetwork;
  connection: ConnectionSummary | null;
  canEdit: boolean;
  now: number;
  test: (form: FormData) => Promise<ConnectionTestResult>;
  connect: (form: FormData) => Promise<ConnectionResult>;
  close: () => void;
  onSaved: (result: ConnectionResult) => void;
};

export function TokenGuide({ network, connection, canEdit, now, test, connect, close, onSaved }: TokenGuideProps) {
  const id = useId();
  const networksT = useTranslations("app.redes");
  const t = useTranslations("app.guiaToken");
  const locale = useLocale();
  const info = networkCatalog(networksT as unknown as Translate)[network];
  const root = useRef<HTMLElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [testing, startTest] = useTransition();
  const [saving, startSave] = useTransition();
  const status = tokenStatus(connection, now, t as unknown as Translate, locale);

  useEffect(() => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    root.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    root.current?.focus({ preventScroll: true });
  }, []);

  function formData(): FormData {
    const data = new FormData(form.current!);
    data.set("network", network);
    return data;
  }

  function runTest() {
    setSaveError(null);
    startTest(async () => setTestResult(await test(formData())));
  }

  function save() {
    setSaveError(null);
    startSave(async () => {
      const result = await connect(formData());
      if (!result.ok) return setSaveError(result.message);
      onSaved(result);
      close();
    });
  }

  const fieldInput = (field: CredentialField) => (
    <div key={field.name} className="oml-lb">
      <label htmlFor={`${id}-${field.name}`}>
        {field.label}
      </label>
      <input
        id={`${id}-${field.name}`}
        name={field.name}
        type={field.secret ? "password" : "text"}
        autoComplete="off"
        spellCheck={false}
        maxLength={field.secret ? 4000 : 300}
        className="oml-in"
        disabled={!canEdit}
        onChange={() => setTestResult(null)}
      />
      <p className="oml-hint">{field.help}</p>
    </div>
  );

  return (
    <section ref={root} tabIndex={-1} className="oml-card oml-flush cx-guide" data-brand={network.toLowerCase()} aria-labelledby={`${id}-t`}>
      <header className="cx-guide-header">
        <span className="cx-network-logo">
          <BrandLogo brand={NETWORK_BRANDS[network]} size={24} />
        </span>
        <div className="cx-guide-header-text">
          <h3 id={`${id}-t`} className="cx-guide-title">
            {t("title", { name: info.label })}
          </h3>
          <p className="oml-hint">{info.purpose}</p>
        </div>
        <button type="button" className="oml-btn2 oml-sm" aria-label={t("close")} onClick={close}>
          <X size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      </header>

      <div className="cx-guide-body">
        <ol className="cx-guide-steps">
          {info.guide.map((step, index) => (
            <li key={step.title} className="cx-guide-step">
              <span className="cx-guide-num" aria-hidden="true">
                {index + 1}
              </span>
              <div className="cx-guide-step-text">
                <p className="cx-guide-step-title">
                  <span className="cx-only-reader">{t("stepPrefix", { n: index + 1 })} </span>
                  {step.title}
                </p>
                <p className="cx-guide-step-desc">{step.body}</p>
                {step.link ? (
                  <a href={step.link.url} target="_blank" rel="noopener noreferrer" className="oml-btn2 oml-sm cx-guide-link">
                    {step.link.label}
                    <ArrowUpRight size={15} strokeWidth={2.2} aria-hidden="true" />
                    <span className="cx-only-reader"> {t("newTab")}</span>
                  </a>
                ) : null}
              </div>
              <GuideMedia src={step.media} caption={step.caption} stepNumber={index + 1} />
            </li>
          ))}
        </ol>

        <form ref={form} className="cx-guide-form" autoComplete="off" onSubmit={(event) => event.preventDefault()} aria-label={t("formLabel", { name: info.label })}>
          <p className="cx-guide-status" data-state={HEALTH_STATE_ATTR[status.health]}>
            <span className="cx-guide-status-dot" aria-hidden="true" />
            {connection ? `${status.text} · ${connection.accountName}` : status.text}
          </p>

          <div className="oml-lb">
            <label htmlFor={`${id}-token`}>
              {info.tokenLabel}
            </label>
            <input
              id={`${id}-token`}
              name="token"
              type="password"
              autoComplete="off"
              spellCheck={false}
              required
              minLength={20}
              maxLength={4000}
              className="oml-in cx-guide-token"
              placeholder={t("pastePlaceholder")}
              disabled={!canEdit}
              onChange={() => setTestResult(null)}
            />
            <p className="oml-hint">{info.tokenHint}</p>
          </div>
          {info.fields.map(fieldInput)}

          {canEdit ? (
            <div className="cx-guide-buttons">
              <button type="button" className="oml-btn2" onClick={runTest} disabled={testing || saving}>
                {testing ? <LoaderCircle size={17} className="cx-spinning" aria-hidden="true" /> : <RefreshCw size={16} strokeWidth={2.2} aria-hidden="true" />}
                {testing ? t("testing") : t("test")}
              </button>
              <button type="button" className="oml-btn" onClick={save} disabled={!testResult?.ok || saving || testing}>
                {saving ? t("saving") : t("save")}
              </button>
            </div>
          ) : (
            <p className="oml-hint">{t("ownerOnly")}</p>
          )}

          <div aria-live="polite">
            {testResult ? (
              <p className="oml-notice" data-tone={testResult.ok ? "ok" : "bad"}>
                {testResult.ok ? <Check size={17} strokeWidth={2.4} aria-hidden="true" /> : null}
                <span>
                  {testResult.message}
                  {testResult.ok && testResult.expiresAt ? ` ${t("expiresOn", { date: formatDate(locale, testResult.expiresAt) })}` : ""}
                  {testResult.ok ? ` ${t("nowSave")}` : ""}
                </span>
              </p>
            ) : null}
            {saveError ? (
              <p role="alert" className="oml-notice" data-tone="bad">
                {saveError}
              </p>
            ) : null}
          </div>

          <div className="cx-guide-renew">
            <ShieldCheck size={18} strokeWidth={2} aria-hidden="true" />
            <p>
              <strong>{t("renewal")}</strong> {info.renewal}
            </p>
          </div>
        </form>
      </div>
    </section>
  );
}
