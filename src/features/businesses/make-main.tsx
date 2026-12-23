"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { setPrimaryAction } from "@/features/businesses/actions";

export function MakeMain({ businessId, name }: { businessId: string; name: string }) {
  const t = useTranslations("app.business");
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        className="oml-btn3 oml-sm"
        aria-label={t("makeMainOf", { name })}
        aria-busy={pending}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const done = await setPrimaryAction(businessId);
            setFailed(!done.ok);
          })
        }
      >
        {t("makeMain")}
      </button>
      {failed ? (
        <span role="alert" className="oml-s oml-bad">
          {t("makeMainFailed")}
        </span>
      ) : null}
    </>
  );
}
