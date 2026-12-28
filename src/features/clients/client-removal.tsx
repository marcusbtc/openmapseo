"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";

import { deleteClientAction, revokeClientAction } from "./actions";
import type { EditedClient } from "./client-dialog";
import { useWork } from "@/ui/state/use-work";

type Removal = "revoke" | "delete";

const TEXTS = {
  revoke: { ask: "revokeAsk", confirm: "revokeConfirm" },
  delete: { ask: "deleteAsk", confirm: "deleteConfirm" },
} as const;

export function ClientRemoval({ client, onDone }: { client: EditedClient; onDone: () => void }) {
  const t = useTranslations("app.clients");
  const [asking, setAsking] = useState<Removal | null>(null);
  const [pending, start] = useWork();

  const confirm = (removal: Removal) =>
    start(async () => {
      const result = await (removal === "revoke" ? revokeClientAction : deleteClientAction)(client.id);
      if (!result.ok) {
        toast.error(t(`errors.${result.code}`));
        return;
      }
      if (removal === "revoke") toast.success(t("linkRevoked"));
      onDone();
    });

  return (
    <div className="cl-removal">
      {asking ? (
        <>
          <p className="oml-s" role="status">
            {t(TEXTS[asking].ask)}
          </p>
          <div className="oml-row">
            <button type="button" className="oml-btn oml-danger" onClick={() => confirm(asking)} disabled={pending} aria-busy={pending}>
              {t(TEXTS[asking].confirm)}
            </button>
            <button type="button" className="oml-btn2" onClick={() => setAsking(null)} disabled={pending}>
              {t("keep")}
            </button>
          </div>
        </>
      ) : (
        <div className="oml-row">
          {client.shared ? (
            <button type="button" className="oml-btn3" onClick={() => setAsking("revoke")}>
              {t("revoke")}
            </button>
          ) : null}
          <button type="button" className="oml-btn3 oml-bad" onClick={() => setAsking("delete")}>
            {t("delete")}
          </button>
        </div>
      )}
    </div>
  );
}
