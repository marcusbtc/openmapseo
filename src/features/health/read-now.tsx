"use client";

import Link from "@/ui/app/link";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { readHealthAction } from "@/features/health/actions";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

export type ReadTexts = {
  button: string;
  cost: string;
  balance: string;
  readingNow: string;
  topUp: string;
  done: string;
  repeated: string;
  errorBalance: string;
  errorNoAccess: string;
  errorApi: string;
  errorNotFound: string;
  errorOther: string;
  errorInvalid: string;
  errorNoProfile: string;
};

function fill(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (integer, key: string) => (key in values ? String(values[key]) : integer));
}

function newKey(): string {
  return `l${crypto.randomUUID().replace(/-/g, "")}`;
}

export function ReadNow({ profileId, t, highlight }: { profileId: string; t: ReadTexts; highlight: boolean }) {
  const [pending, begin] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "erro"; text: string; balance?: boolean } | null>(null);
  const key = useRef<string | null>(null);

  function read() {
    key.current ??= newKey();
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof readHealthAction>>;
      try {
        r = await readHealthAction(profileId, used);
      } catch {
        setNotice({ tone: "erro", text: t.errorApi });
        return;
      }
      key.current = null;
      if (r.ok) {
        setNotice({ tone: "ok", text: fill(r.repeated ? t.repeated : t.done, { rating: r.score }) });
        return;
      }
      switch (r.codigo) {
        case "saldo":
          setNotice({ tone: "erro", text: fill(t.errorBalance, { balance: r.saldo }), balance: true });
          break;
        case "sem_acesso":
          setNotice({ tone: "erro", text: t.errorNoAccess });
          break;
        case "nao_achou":
          setNotice({ tone: "erro", text: t.errorNotFound });
          break;
        case "outro_perfil":
          setNotice({ tone: "erro", text: t.errorOther });
          break;
        case "sem_perfil":
          setNotice({ tone: "erro", text: t.errorNoProfile });
          break;
        case "invalido":
          setNotice({ tone: "erro", text: t.errorInvalid });
          break;
        default:
          setNotice({ tone: "erro", text: t.errorApi });
      }
    });
  }

  return (
    <div className="health-read" data-health="read">
      <div className="health-read-line">
        <button type="button" className={highlight ? "oml-btn" : "oml-btn2"} onClick={read} disabled={pending} aria-busy={pending}>
          {pending ? t.readingNow : t.button}
        </button>
        <WhenBilling uses="data">
          <p className="health-read-cost">
            {t.cost} · {t.balance}
          </p>
        </WhenBilling>
      </div>
      {notice ? (
        <p className={notice.tone === "ok" ? "health-read-notice oml-ok" : "health-read-notice oml-bad"} role="status">
          {notice.text}{" "}
          {notice.balance ? (
            <Link href={PURCHASE_PATH}>
              {t.topUp}
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
