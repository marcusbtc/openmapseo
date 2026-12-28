"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { startTransition, useRef, type FormEvent } from "react";

import { saveIntegrationAction, type IntegrationResult } from "@/features/settings/integration-actions";
import type { Field, GroupId, Provider } from "@/platform/integration-catalog";
import type { FieldSummary } from "@/platform/config";
import { protectedAddress } from "@/features/site/protected-email";
import { useAnswer } from "@/ui/state/use-work";

function SaveButton({ pending, tested }: { pending: boolean; tested: boolean }) {
  const t = useTranslations("app.telas.integrations");
  const ts = useTranslations("app.telas.settings");
  const label = tested ? t("saveTest") : ts("save");
  const busy = tested ? t("testing") : ts("saving");
  return (
    <button type="submit" className="oml-btn" disabled={pending} aria-busy={pending}>
      {pending ? busy : label}
    </button>
  );
}

function inputType(field: Field): string {
  if (field.secret) return "password";
  return field.type ?? "text";
}

export function IntegrationForm({ group, provider, summary }: { group: GroupId; provider: Provider; summary?: Record<string, FieldSummary> }) {
  const t = useTranslations("app.telas.integrations");
  const formRef = useRef<HTMLFormElement>(null);
  const [result, submit, pending] = useAnswer<IntegrationResult, FormData>(async (previous, form) => {
    const next = await saveIntegrationAction(group, provider.id, previous, form);
    if (next?.ok) formRef.current?.reset();
    return next;
  }, null);
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    startTransition(() => submit(form));
  };
  return (
    <form ref={formRef} onSubmit={send} className="st-form">
      {provider.whereToGet ? (
        <div className="oml-row">
          <a href={provider.whereToGet.link} target="_blank" rel="noreferrer" className="oml-btn2 oml-sm">
            {provider.whereToGet.text} <ExternalLink size={16} aria-hidden="true" />
          </a>
        </div>
      ) : null}
      {provider.fields.map((field) => {
        const current = summary?.[field.id];
        const hint = field.hint ? t.rich(`${group}.fields.${field.id}.hint`, { address: protectedAddress }) : null;
        return (
          <label key={field.id} className="oml-lb">
            <span>
              {t(`${group}.fields.${field.id}.label`)}
              {field.optional ? <span className="oml-hint"> {t("optional")}</span> : null}
            </span>
            <input
              className="oml-in"
              name={field.id}
              type={inputType(field)}
              defaultValue={field.secret ? "" : (current?.display ?? "")}
              placeholder={field.secret && current?.filled ? t("savedKeep", { last: current.display }) : field.example}
              autoComplete="off"
              spellCheck={false}
            />
            {hint ? <span className="oml-hint">{hint}</span> : null}
          </label>
        );
      })}
      <div className="st-form-actions">
        <SaveButton pending={pending} tested={group === "ai"} />
        {result && !pending ? (
          <p role={result.ok ? "status" : "alert"} className={`oml-s ${result.ok ? "oml-ok" : "oml-bad"}`}>
            {result.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
