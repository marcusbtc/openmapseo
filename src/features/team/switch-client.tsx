"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { setPrimaryAction } from "@/features/businesses/actions";

import "./team.css";

export function SwitchClient({ perfilId, rotulo, destination }: { perfilId: string; rotulo: string; destination?: string }) {
  const t = useTranslations("app.equipe");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  return (
    <span className="oml-row eq-swap">
      <button
        type="button"
        className="oml-btn2 oml-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await setPrimaryAction(perfilId);
            if (!r.ok) {
              setError(true);
              return;
            }
            setError(false);
            if (destination) router.push(destination);
            else router.refresh();
          })
        }
      >
        {pending ? t("switching") : rotulo}
      </button>
      {error ? (
        <span role="alert" className="oml-s oml-bad">
          {t("switchFailed")}
        </span>
      ) : null}
    </span>
  );
}
