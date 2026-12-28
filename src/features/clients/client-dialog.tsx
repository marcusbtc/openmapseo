"use client";

import { Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";

import { ClientForm } from "./client-form";
import { ClientRemoval } from "./client-removal";

export type ProfileOption = { id: string; name: string; city: string | null };
export type EditedClient = { id: string; name: string; shared: boolean; locations: string[] };

export function ClientDialog({ profiles, client }: { profiles: ProfileOption[]; client?: EditedClient }) {
  const t = useTranslations("app.clients");
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  const show = () => {
    setOpen(true);
    dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();

  return (
    <>
      <button type="button" className={client ? "oml-btn3 cl-edit" : "oml-btn"} onClick={show} aria-label={client ? `${t("edit")}: ${client.name}` : undefined}>
        {client ? null : <Plus size={16} strokeWidth={2} aria-hidden="true" />}
        {t(client ? "edit" : "newTitle")}
      </button>
      <dialog ref={dialog} className="oml-dialog" aria-labelledby={title} onClose={() => setOpen(false)}>
        <div className="oml-dialog-head">
          <h2 className="oml-h2" id={title}>
            {t(client ? "editTitle" : "newTitle")}
          </h2>
          <button type="button" className="oml-btn3" onClick={close} aria-label={t("close")}>
            <X size={16} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </div>
        {open ? (
          <>
            <ClientForm profiles={profiles} client={client} onDone={close} />
            {client ? <ClientRemoval client={client} onDone={close} /> : null}
          </>
        ) : null}
      </dialog>
    </>
  );
}
