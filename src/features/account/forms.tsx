"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { deleteAccount, saveProfile, type AccountResult } from "@/features/account/actions";

function Notice({ r }: { r: AccountResult | null }) {
  if (!r) return null;
  return (
    <p role={r.ok ? "status" : "alert"} className={`oml-s st-notice ${r.ok ? "oml-ok" : "oml-bad"}`}>
      {r.ok ? <Check size={15} strokeWidth={2.4} aria-hidden="true" /> : null}
      {r.mensagem}
    </p>
  );
}

export function ProfileForm({ nome, email }: { nome: string; email: string }) {
  const t = useTranslations("app.telas.accountForms");
  const ts = useTranslations("app.telas.settings");
  const router = useRouter();
  const [r, setR] = useState<AccountResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="st-form"
      aria-label={t("yourData")}
      action={(f) =>
        start(async () => {
          const res = await saveProfile(f);
          setR(res);
          if (res.ok) router.refresh();
        })
      }
    >
      <label className="oml-lb" htmlFor="conta-nome">
        {ts("name")}
        <input id="conta-nome" name="nome" className="oml-in" defaultValue={nome} autoComplete="name" maxLength={80} required aria-invalid={r?.campo === "nome"} />
      </label>
      <label className="oml-lb" htmlFor="conta-email">
        {t("emailLabel")}
        <input id="conta-email" type="email" className="oml-in" value={email} readOnly aria-describedby="conta-email-hint" />
        <span id="conta-email-hint" className="oml-hint">
          {t("signInEmailHint")}
        </span>
      </label>
      <div className="st-form-actions">
        <button type="submit" className="oml-btn" disabled={pending}>
          {pending ? ts("saving") : t("saveData")}
        </button>
        <Notice r={r} />
      </div>
    </form>
  );
}

export function DeleteAccountForm({ dono, plan = false }: { dono: boolean; plan?: boolean }) {
  const t = useTranslations("app.telas.accountForms");
  const [r, setR] = useState<AccountResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="st-form"
      action={(f) =>
        start(async () => {
          setR(await deleteAccount(f));
        })
      }
    >
      <p className="oml-s">{t("deleteBody")}</p>
      {plan ? <p className="oml-s">{t("deletePlanEnds")}</p> : null}
      {dono ? (
        <>
          <div className="st-form-grid">
            <label className="oml-lb" htmlFor="delete-confirm">
              {t("deleteConfirm", { keyword: t("deleteWord") })}
              <input id="delete-confirm" name="confirm" className="oml-in" autoComplete="off" required aria-invalid={r?.campo === "confirm"} />
            </label>
          </div>
          <div className="st-form-actions">
            <button type="submit" className="oml-btn2 st-danger" disabled={pending}>
              {pending ? t("deleting") : t("deleteButton")}
            </button>
            <Notice r={r} />
          </div>
        </>
      ) : (
        <p className="oml-s">{t("deleteOwnerOnly")}</p>
      )}
    </form>
  );
}
