"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { deleteAccount, saveProfile, savePreferences, type AccountResult } from "@/features/account/actions";
import { Avatar, type MenuUser } from "@/ui/app/account-menu";
import { ProtectedEmailText } from "@/features/site/protected-email";
import {
  PROFILE_PHOTO_FILENAME_HEADER,
  PROFILE_PHOTO_MIME_HEADER,
  PROFILE_PHOTO_UPLOAD_URL,
  validateProfilePhotoFile,
} from "@/features/account/profile-client";

function Notice({ r }: { r: AccountResult | null }) {
  if (!r) return null;
  return (
    <p role={r.ok ? "status" : "alert"} className={`oml-s st-notice ${r.ok ? "oml-ok" : "oml-bad"}`}>
      {r.ok ? <Check size={15} strokeWidth={2.4} aria-hidden="true" /> : null}
      {r.mensagem}
    </p>
  );
}

export function AccountPhoto({ user, desde }: { user: MenuUser; desde?: string }) {
  const t = useTranslations("app.telas.accountForms");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState(user.photo);
  const [busy, setBusy] = useState<"enviando" | "removendo" | null>(null);
  const [r, setR] = useState<AccountResult | null>(null);

  async function send(f: File) {
    const v = validateProfilePhotoFile(f);
    if (!v.ok) return setR({ ok: false, mensagem: t(`photoErr.${v.codigo}`) });
    setBusy("enviando");
    setR(null);
    try {
      const res = await fetch(PROFILE_PHOTO_UPLOAD_URL, {
        method: "POST",
        headers: { "Content-Type": v.mimeType, [PROFILE_PHOTO_MIME_HEADER]: v.mimeType, [PROFILE_PHOTO_FILENAME_HEADER]: encodeURIComponent(f.name) },
        body: f,
      });
      const d = (await res.json().catch(() => ({}))) as { error?: string; fotoPerfil?: string | null };
      if (!res.ok) return setR({ ok: false, mensagem: d.error ?? t("photoErr.generico") });
      setPhoto(d.fotoPerfil ?? null);
      setR({ ok: true, mensagem: t("photoUpdated") });
      router.refresh();
    } catch {
      setR({ ok: false, mensagem: t("photoErr.generico") });
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setBusy("removendo");
    setR(null);
    try {
      const res = await fetch(PROFILE_PHOTO_UPLOAD_URL, { method: "DELETE" });
      if (!res.ok) return setR({ ok: false, mensagem: t("photoErr.generico") });
      setPhoto(null);
      setR({ ok: true, mensagem: t("photoRemoved") });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="st-profile">
      <Avatar u={{ ...user, photo }} size={56} />
      <div className="st-profile-who">
        <strong>{user.name || <ProtectedEmailText address={user.email} />}</strong>
        <span className="oml-s" title={user.email}>
          {user.name && user.name !== user.email ? (
            <>
              <ProtectedEmailText address={user.email} />
              {desde ? " · " : null}
            </>
          ) : null}
          {desde}
        </span>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="cx-only-reader"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void send(f);
        }}
      />
      <div className="oml-row st-profile-actions">
        <button type="button" className="oml-btn2 oml-sm" onClick={() => input.current?.click()} disabled={!!busy} title={t("photoHint")}>
          {busy === "enviando" ? t("sending") : photo ? t("changePhoto") : t("uploadPhoto")}
        </button>
        {photo ? (
          <button type="button" className="oml-btn3 oml-sm st-danger" onClick={() => void remove()} disabled={!!busy}>
            {busy === "removendo" ? t("removing") : t("remove")}
          </button>
        ) : null}
      </div>
      <Notice r={r} />
    </div>
  );
}

export function ProfileForm({ nome, email, telefone }: { nome: string; email: string; telefone: string }) {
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
          {t("emailGoogleHint")}
        </span>
      </label>
      <label className="oml-lb" htmlFor="conta-telefone">
        {t("whatsapp")}
        <input id="conta-telefone" name="telefone" type="tel" inputMode="tel" className="oml-in oml-mono" defaultValue={telefone} autoComplete="tel" maxLength={20} placeholder="(32) 99999-9999" aria-invalid={r?.campo === "telefone"} />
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

export function PreferencesForm({ emailNotifications }: { emailNotifications: boolean }) {
  const t = useTranslations("app.telas.accountForms");
  const ts = useTranslations("app.telas.settings");
  const router = useRouter();
  const [r, setR] = useState<AccountResult | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="st-form"
      aria-labelledby="cx-prefs-t"
      action={(f) =>
        start(async () => {
          const res = await savePreferences(f);
          setR(res);
          if (res.ok) router.refresh();
        })
      }
    >
      <h2 id="cx-prefs-t" className="oml-h2">
        {t("emailNotices")}
      </h2>
      <label className="st-option">
        <input type="checkbox" name="notificacoesEmail" defaultChecked={emailNotifications} />
        {t("emailNoticesBody")}
      </label>
      <div className="st-form-actions">
        <button type="submit" className="oml-btn2" disabled={pending}>
          {pending ? ts("saving") : ts("save")}
        </button>
        <Notice r={r} />
      </div>
    </form>
  );
}

export function DeleteAccountForm({ dono }: { dono: boolean }) {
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
