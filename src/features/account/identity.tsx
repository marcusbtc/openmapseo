"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { saveProfile } from "@/features/account/actions";
import {
  PROFILE_PHOTO_FILENAME_HEADER,
  PROFILE_PHOTO_MIME_HEADER,
  PROFILE_PHOTO_UPLOAD_URL,
  validateProfilePhotoFile,
} from "@/features/account/profile-client";
import { ProtectedEmailText } from "@/features/site/protected-email";
import { Avatar, type MenuUser } from "@/features/shell/account-menu";
import { useWork } from "@/ui/state/use-work";
import { ActionForm } from "@/ui/state/action-form";

type Outcome = { ok: boolean; text: string };

function OutcomeLine({ outcome }: { outcome: Outcome | null }) {
  if (!outcome) return null;
  return (
    <p role={outcome.ok ? "status" : "alert"} className="ma-outcome" data-ok={outcome.ok}>
      {outcome.text}
    </p>
  );
}

export function Identity({ user, children }: { user: MenuUser; children: ReactNode }) {
  const t = useTranslations("app.telas.accountForms");
  const ts = useTranslations("app.telas.settings");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const [photo, setPhoto] = useState(user.photo);
  const [photoBusy, setPhotoBusy] = useState<"sending" | "removing" | null>(null);
  const [editing, setEditing] = useState(false);
  const [saving, startSaving] = useWork();
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    if (editing) nameField.current?.select();
    else if (wasEditing.current) editButton.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  async function changePhoto(busy: "sending" | "removing", request: RequestInit, done: string) {
    setPhotoBusy(busy);
    setOutcome(null);
    try {
      const response = await fetch(PROFILE_PHOTO_UPLOAD_URL, request);
      const body = (await response.json().catch(() => ({}))) as { error?: string; fotoPerfil?: string | null };
      if (!response.ok) return setOutcome({ ok: false, text: body.error ?? t("photoErr.generico") });
      setPhoto(busy === "sending" ? (body.fotoPerfil ?? null) : null);
      setOutcome({ ok: true, text: done });
      router.refresh();
    } catch {
      setOutcome({ ok: false, text: t("photoErr.generico") });
    } finally {
      setPhotoBusy(null);
      if (file.current) file.current.value = "";
    }
  }

  function sendPhoto(chosen: File) {
    const checked = validateProfilePhotoFile(chosen);
    if (!checked.ok) return setOutcome({ ok: false, text: t(`photoErr.${checked.code}`) });
    const headers = { "Content-Type": checked.mimeType, [PROFILE_PHOTO_MIME_HEADER]: checked.mimeType, [PROFILE_PHOTO_FILENAME_HEADER]: encodeURIComponent(chosen.name) };
    return changePhoto("sending", { method: "POST", headers, body: chosen }, t("photoUpdated"));
  }

  function saveName(form: FormData) {
    startSaving(async () => {
      const result = await saveProfile(form);
      setOutcome({ ok: result.ok, text: result.message });
      if (!result.ok) return;
      setEditing(false);
      router.refresh();
    });
  }

  function openEditor(open: boolean) {
    setOutcome(null);
    setEditing(open);
  }

  return (
    <section className="oml-hero-panel ma-identity" aria-label={t("yourData")}>
      <Avatar u={{ ...user, photo }} size={88} />
      {editing ? (
        <ActionForm
          className="ma-name-form"
          action={saveName}
          onKeyDown={(event) => {
            if (event.key === "Escape") openEditor(false);
          }}
        >
          <label className="oml-lb ma-name-label">
            {ts("name")}
            <input ref={nameField} name="nome" className="oml-in oml-in-navy" defaultValue={user.name} autoComplete="name" minLength={2} maxLength={80} required />
          </label>
          <div className="oml-row">
            <button type="submit" className="oml-btn oml-sm" disabled={saving}>
              {saving ? ts("saving") : ts("save")}
            </button>
            <button type="button" className="oml-btn3 oml-sm ma-quiet" onClick={() => openEditor(false)}>
              {ts("cancel")}
            </button>
          </div>
        </ActionForm>
      ) : (
        <div className="ma-who">
          <h2 className="ma-name">{user.name || <ProtectedEmailText address={user.email} />}</h2>
          <ProtectedEmailText className="ma-email" address={user.email} />
          {children}
        </div>
      )}
      <OutcomeLine outcome={outcome} />
      {editing ? null : (
        <div className="oml-row ma-identity-actions">
          <button ref={editButton} type="button" className="oml-btn2 oml-sm" onClick={() => openEditor(true)}>
            {t("editName")}
          </button>
          <button type="button" className="oml-btn2 oml-sm" onClick={() => file.current?.click()} disabled={photoBusy !== null}>
            {photoBusy === "sending" ? t("sending") : photo ? t("changePhoto") : t("uploadPhoto")}
          </button>
          {photo ? (
            <button type="button" className="oml-btn3 oml-sm ma-quiet" onClick={() => void changePhoto("removing", { method: "DELETE" }, t("photoRemoved"))} disabled={photoBusy !== null}>
              {photoBusy === "removing" ? t("removing") : t("removePhoto")}
            </button>
          ) : null}
        </div>
      )}
      <input
        ref={file}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="cx-only-reader"
        tabIndex={-1}
        aria-label={t("uploadPhoto")}
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          if (chosen) void sendPhoto(chosen);
        }}
      />
    </section>
  );
}
