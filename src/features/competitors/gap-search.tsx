"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { searchGapAction } from "@/features/competitors/actions";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

export type GapSearchTexts = {
  label: string;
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
  unavailableError: string;
  errorOther: string;
  connectionError: string;
};

export type GapOption = { placeId: string; label: string };

function fill(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (integer, key: string) => (key in values ? String(values[key]) : integer));
}

function newKey(): string {
  return `l${crypto.randomUUID().replace(/-/g, "")}`;
}

export function SearchGap({ profileId, t, options, initial, lowBalance = false }: { profileId: string; t: GapSearchTexts; options: GapOption[]; initial: string | null; lowBalance?: boolean }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [preferred, setPreferred] = useState(initial);
  const chosen = options.some((o) => o.placeId === preferred) ? preferred! : (options[0]?.placeId ?? "");
  const [notice, setNotice] = useState<{ tone: "ok" | "erro"; text: string; balance?: boolean } | null>(null);
  const key = useRef<{ placeId: string; key: string } | null>(null);

  function search() {
    if (!chosen) return;
    if (key.current?.placeId !== chosen) key.current = { placeId: chosen, key: newKey() };
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof searchGapAction>>;
      try {
        r = await searchGapAction(profileId, used.placeId, used.key);
      } catch {
        setNotice({ tone: "erro", text: t.connectionError });
        return;
      }
      key.current = null;
      if (r.ok) {
        setNotice({ tone: "ok", text: r.repeated ? t.repeated : fill(t.done, { total: r.total }) });
        router.refresh();
        return;
      }
      switch (r.code) {
        case "saldo":
          setNotice({ tone: "erro", text: fill(t.errorCredits, { price: r.price, balance: r.balance }), balance: true });
          break;
        case "busca":
          setNotice({ tone: "erro", text: t.searchError });
          break;
        case "vazio":
          setNotice({ tone: "erro", text: t.errorEmpty });
          break;
        case "indisponivel":
          setNotice({ tone: "erro", text: t.unavailableError });
          break;
        default:
          setNotice({ tone: "erro", text: t.errorOther });
      }
    });
  }

  return (
    <div className="cc-search">
      <div className="cc-gap-form">
        <label className="oml-lb cc-gap-field">
          {t.label}
          <select className="oml-in" value={chosen} onChange={(e) => setPreferred(e.target.value)} disabled={pending}>
            {options.map((o) => (
              <option key={o.placeId} value={o.placeId}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="oml-btn2" onClick={search} disabled={pending || !chosen} aria-busy={pending}>
          {pending ? t.searching : t.button}
        </button>
      </div>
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
      {notice ? (
        <p className={notice.tone === "ok" ? "cc-search-notice oml-ok" : "cc-search-notice oml-bad"} role="status" aria-live="polite">
          {notice.text} {notice.balance ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </div>
  );
}
