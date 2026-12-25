"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { searchGapAction } from "@/features/competitors/actions";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

export type GapSearchTexts = {
  rotulo: string;
  botao: string;
  searching: string;
  custo: string;
  saldo: string;
  topUp: string;
  addCredits?: string;
  feito: string;
  repetido: string;
  erroSaldo: string;
  searchError: string;
  erroVazio: string;
  unavailableError: string;
  erroOutro: string;
  connectionError: string;
};

export type GapOption = { placeId: string; rotulo: string };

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
  const [notice, setNotice] = useState<{ tom: "ok" | "erro"; texto: string; saldo?: boolean } | null>(null);
  const key = useRef<{ placeId: string; chave: string } | null>(null);

  function search() {
    if (!chosen) return;
    if (key.current?.placeId !== chosen) key.current = { placeId: chosen, chave: newKey() };
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof searchGapAction>>;
      try {
        r = await searchGapAction(profileId, used.placeId, used.chave);
      } catch {
        setNotice({ tom: "erro", texto: t.connectionError });
        return;
      }
      key.current = null;
      if (r.ok) {
        setNotice({ tom: "ok", texto: r.repetida ? t.repetido : fill(t.feito, { total: r.total }) });
        router.refresh();
        return;
      }
      switch (r.codigo) {
        case "saldo":
          setNotice({ tom: "erro", texto: fill(t.erroSaldo, { price: r.preco, balance: r.saldo }), saldo: true });
          break;
        case "busca":
          setNotice({ tom: "erro", texto: t.searchError });
          break;
        case "vazio":
          setNotice({ tom: "erro", texto: t.erroVazio });
          break;
        case "indisponivel":
          setNotice({ tom: "erro", texto: t.unavailableError });
          break;
        default:
          setNotice({ tom: "erro", texto: t.erroOutro });
      }
    });
  }

  return (
    <div className="cc-search">
      <div className="cc-gap-form">
        <label className="oml-lb cc-gap-field">
          {t.rotulo}
          <select className="oml-in" value={chosen} onChange={(e) => setPreferred(e.target.value)} disabled={pending}>
            {options.map((o) => (
              <option key={o.placeId} value={o.placeId}>
                {o.rotulo}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="oml-btn2" onClick={search} disabled={pending || !chosen} aria-busy={pending}>
          {pending ? t.searching : t.botao}
        </button>
      </div>
      <WhenBilling uses="data">
        <p className="cc-search-cost">
          {t.custo} · <span className={lowBalance ? "cc-balance-low" : undefined}>{t.saldo}</span>
          {lowBalance && !notice?.saldo ? (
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
        <p className={notice.tom === "ok" ? "cc-search-notice oml-ok" : "cc-search-notice oml-bad"} role="status" aria-live="polite">
          {notice.texto} {notice.saldo ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </div>
  );
}
