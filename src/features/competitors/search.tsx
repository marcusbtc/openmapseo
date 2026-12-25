"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { searchCompetitorsAction } from "@/features/competitors/actions";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

export type SearchTexts = {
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
  missingError: string;
  erroOutro: string;
};

function fill(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (integer, key: string) => (key in values ? String(values[key]) : integer));
}

function newKey(): string {
  return `c${crypto.randomUUID().replace(/-/g, "")}`;
}

export function SearchCompetitors({ profileId, t, desligado = false, lowBalance = false }: { profileId: string; t: SearchTexts; desligado?: boolean; lowBalance?: boolean }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [notice, setNotice] = useState<{ tom: "ok" | "erro"; texto: string; saldo?: boolean } | null>(null);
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
        setNotice({ tom: "erro", texto: t.searchError });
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
        case "sem_segmento":
        case "sem_cidade":
          setNotice({ tom: "erro", texto: t.missingError });
          break;
        default:
          setNotice({ tom: "erro", texto: t.erroOutro });
      }
    });
  }

  return (
    <div className="cc-search">
      <div className="cc-search-line">
        <button type="button" className="oml-btn" onClick={search} disabled={pending || desligado} aria-busy={pending}>
          {pending ? t.searching : t.botao}
        </button>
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
      </div>
      {notice ? (
        <p className={notice.tom === "ok" ? "cc-search-notice oml-ok" : "cc-search-notice oml-bad"} role="status">
          {notice.texto} {notice.saldo ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </div>
  );
}
