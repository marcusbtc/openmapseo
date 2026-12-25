"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { searchCompetitorsAction } from "@/features/competitors/actions";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

export type SearchTexts = {
  button: string;
  searching: string;
  cost: string;
  balance: string;
  topUp: string;
  addCredits?: string;
  done: string;
  repeated: string;
  errorCredits: string;
  searchError: string;
  errorEmpty: string;
  missingError: string;
  errorOther: string;
};

function fill(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (integer, key: string) => (key in values ? String(values[key]) : integer));
}

function newKey(): string {
  return `c${crypto.randomUUID().replace(/-/g, "")}`;
}

export function SearchCompetitors({ profileId, t, disabled = false, lowBalance = false }: { profileId: string; t: SearchTexts; disabled?: boolean; lowBalance?: boolean }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "erro"; text: string; balance?: boolean } | null>(null);
  const key = useRef<string | null>(null);

  function search() {
    key.current ??= newKey();
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof searchCompetitorsAction>>;
      try {
        r = await searchCompetitorsAction(profileId, used);
      } catch {
        setNotice({ tone: "erro", text: t.searchError });
        return;
      }
      key.current = null;
      if (r.ok) {
        setNotice({ tone: "ok", text: r.repeated ? t.repeated : fill(t.done, { total: r.total }) });
        router.refresh();
        return;
      }
      switch (r.codigo) {
        case "saldo":
          setNotice({ tone: "erro", text: fill(t.errorCredits, { price: r.price, balance: r.balance }), balance: true });
          break;
        case "busca":
          setNotice({ tone: "erro", text: t.searchError });
          break;
        case "vazio":
          setNotice({ tone: "erro", text: t.errorEmpty });
          break;
        case "sem_segmento":
        case "sem_cidade":
          setNotice({ tone: "erro", text: t.missingError });
          break;
        default:
          setNotice({ tone: "erro", text: t.errorOther });
      }
    });
  }

  return (
    <div className="cc-search">
      <div className="cc-search-line">
        <button type="button" className="oml-btn" onClick={search} disabled={pending || disabled} aria-busy={pending}>
          {pending ? t.searching : t.button}
        </button>
        <WhenBilling uses="data">
          <p className="cc-search-cost">
            {t.cost} · <span className={lowBalance ? "cc-balance-low" : undefined}>{t.balance}</span>
            {lowBalance && !notice?.balance ? (
              <>
                {" "}
                <Link className="cc-add-credits" href={PURCHASE_PATH}>
                  {t.addCredits ?? t.topUp}
                </Link>
              </>
            ) : null}
          </p>
        </WhenBilling>
      </div>
      {notice ? (
        <p className={notice.tone === "ok" ? "cc-search-notice oml-ok" : "cc-search-notice oml-bad"} role="status">
          {notice.text} {notice.balance ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </div>
  );
}
