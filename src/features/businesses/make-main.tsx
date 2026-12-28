"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { setPrimaryAction } from "@/features/businesses/actions";
import { useWork } from "@/ui/state/use-work";

export function MakeMain({ businessId, name }: { businessId: string; name: string }) {
  const t = useTranslations("app.business");
  const [pending, start] = useWork();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        type="button"
        className="oml-btn3 oml-sm"
        aria-label={`${t("makeMain")}: ${name}`}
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
