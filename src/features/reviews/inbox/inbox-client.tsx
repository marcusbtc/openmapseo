"use client";

import { useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";

import styles from "./inbox.module.css";
import { ActionForm, PendingButton } from "@/ui/state/action-form";

export function BulkDraftForm({
  action,
  price,
  aiOn,
  back,
  draftKey,
  canDraft,
  children,
}: {
  action: (form: FormData) => void | Promise<void>;
  price: number;
  aiOn: boolean;
  back: string;
  draftKey: string;
  canDraft: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("app.reviewsInbox");
  const [count, setCount] = useState(0);
  const cost = aiOn ? count * price : 0;
  return (
    <ActionForm
      action={action}
      className="oml-col"
      onChange={(event) => {
        const form = event.currentTarget;
        setCount(form.querySelectorAll('input[name="id"]:checked').length);
      }}
    >
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="key" value={draftKey} />
      <input type="hidden" name="expected" value={cost} />
      {canDraft ? (
        <div className={`oml-soft oml-row ${styles.bar} ${styles.barEnds}`}>
          <span className={`oml-s ${styles.cost}`} aria-live="polite">
            {count ? t("selectedCost", { count, credits: cost }) : t("selectHint")}
          </span>
          <PendingButton className="oml-btn2 oml-sm" disabled={count === 0}>{t("draftSelected", { count, credits: cost })}</PendingButton>
        </div>
      ) : null}
      {children}
    </ActionForm>
  );
}
