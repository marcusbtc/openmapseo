"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { PURCHASE_PATH } from "@/features/credits/purchase-path";
import { WhenBilling } from "@/features/credits/when-billing";
import { verifyCitationsAction, type CitationsActionOutcome } from "@/features/citations/actions";
import { useWork } from "@/ui/state/use-work";

type Notice = { tone: "ok" | "bad"; text: string; topUp?: boolean };

const ERROR_TEXT = { sem_acesso: "errorNoAccess", sem_perfil: "errorNoProfile", sem_nap: "errorNoProfile", invalido: "errorInvalid", api: "errorApi" } as const;

export function VerifyNow({ profileId, credits, balance, freeRepeatMinutes, lastCheck }: { profileId: string; credits: number; balance: number; freeRepeatMinutes: number; lastCheck: string | null }) {
  const t = useTranslations("app.citations");
  const router = useRouter();
  const [pending, begin] = useWork();
  const [notice, setNotice] = useState<Notice | null>(null);
  const key = useRef<string | null>(null);

  function noticeOf(outcome: CitationsActionOutcome): Notice {
    if (outcome.ok) return { tone: "ok", text: outcome.repeated ? t("repeated", { min: freeRepeatMinutes }) : t("done", { found: outcome.found, mismatched: outcome.mismatches }) };
    if (outcome.codigo === "saldo") return { tone: "bad", text: t("errorBalance", { balance: outcome.balance }), topUp: true };
    return { tone: "bad", text: t(ERROR_TEXT[outcome.codigo]) };
  }

  function verify() {
    key.current ??= `c${crypto.randomUUID().replace(/-/g, "")}`;
    const used = key.current;
    setNotice(null);
    begin(async () => {
      try {
        const outcome = await verifyCitationsAction(profileId, used);
        key.current = null;
        setNotice(noticeOf(outcome));
        if (outcome.ok) router.refresh();
      } catch {
        setNotice({ tone: "bad", text: t("errorApi") });
      }
    });
  }

  return (
    <>
      <button type="button" className="oml-btn" onClick={verify} disabled={pending} aria-busy={pending}>
        {pending ? t("checking") : lastCheck ? t("checkAgain") : t("checkNow")}
      </button>
      {notice ? (
        <p className="oml-notice" data-tone={notice.tone} role="status">
          {notice.text} {notice.topUp ? <Link href={PURCHASE_PATH}>{t("topUp")}</Link> : null}
        </p>
      ) : null}
      <WhenBilling uses="data">
        <p className="cit-quiet">
          {t("cost", { credits })} · {t("balance", { balance })}
        </p>
      </WhenBilling>
      {lastCheck ? <p className="cit-quiet">{t("lastCheck", { when: lastCheck })}</p> : null}
    </>
  );
}
