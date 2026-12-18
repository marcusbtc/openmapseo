"use client";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { saveIntegrationAction, type IntegrationResult } from "@/features/settings/integration-actions";
import type { Field, GroupId, Provider } from "@/features/settings/integration-catalog";
import type { FieldSummary } from "@/platform/config";
import { protectedAddress } from "@/features/site/protected-email";

function SaveButton() {
  const { pending } = useFormStatus();
  const t = useTranslations("app.telas.integrations");
  return (
    <button type="submit" className="oml-btn2" disabled={pending} aria-busy={pending}>
      {pending ? t("testing") : t("saveTest")}
    </button>
  );
}

function inputType(field: Field): string {
  if (field.secret) return "password";
  return field.type ?? "text";
}

export function IntegrationForm({ group, provider, summary }: { group: GroupId; provider: Provider; summary?: Record<string, FieldSummary> }) {
  const t = useTranslations("app.telas.integrations");
  const [result, submit] = useActionState<IntegrationResult, FormData>(saveIntegrationAction.bind(null, group, provider.id), null);
  return (
    <form action={submit} className="st-form">
      {provider.whereToGet ? (
        <div className="oml-row">
          <a href={provider.whereToGet.link} target="_blank" rel="noreferrer" className="oml-btn2 oml-sm">
            {provider.whereToGet.text} <ExternalLink size={16} strokeWidth={1.5} aria-hidden="true" />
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
        <SaveButton />
        {result ? (
          <p role={result.ok ? "status" : "alert"} className={`oml-s ${result.ok ? "oml-ok" : "oml-bad"}`}>
            {result.message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
