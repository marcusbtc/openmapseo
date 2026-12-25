"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { withBusiness } from "@/features/businesses/address";
import { analyzeDomainAction } from "@/features/domain/actions";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

export type AnalyzeTexts = {
  domainLabel: string;
  countryLabel: string;
  countries: Array<{ valor: string; rotulo: string }>;
  botao: string;
  analyzing: string;
  custo: string;
  saldo: string;
  topUp: string;
  feito: string;
  doneWithoutBacklinks: string;
  repetido: string;
  erroSaldo: string;
  erroSemAcesso: string;
  noSubscriptionError: string;
  domainError: string;
  erroApi: string;
  erroInvalido: string;
};

function fill(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (integer, key: string) => (key in values ? String(values[key]) : integer));
}

export function AnalyzeDomain({ profileId, t, configured, dominioInicial, paisInicial }: { profileId: string | null; t: AnalyzeTexts; configured: boolean; dominioInicial: string; paisInicial: string }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [domain, setDomain] = useState(dominioInicial);
  const [country, setCountry] = useState(paisInicial);
  const [comingFrom, setComingFrom] = useState({ dominioInicial, paisInicial });
  if (comingFrom.dominioInicial !== dominioInicial || comingFrom.paisInicial !== paisInicial) {
    setComingFrom({ dominioInicial, paisInicial });
    setDomain(dominioInicial);
    setCountry(paisInicial);
  }
  const [notice, setNotice] = useState<{ tom: "ok" | "erro"; texto: string; saldo?: boolean } | null>(null);
  const key = useRef<string | null>(null);

  function analyze(e: React.FormEvent) {
    e.preventDefault();
    if (!configured) return;
    key.current ??= `d${crypto.randomUUID().replace(/-/g, "")}`;
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof analyzeDomainAction>>;
      try {
        r = await analyzeDomainAction(profileId, domain, country, used);
      } catch {
        setNotice({ tom: "erro", texto: t.erroApi });
        return;
      }
      key.current = null;
      if (r.ok) {
        setNotice({ tom: "ok", texto: r.repetida ? t.repetido : r.backlinks ? t.feito : t.doneWithoutBacklinks });
        setDomain(r.dominio);
        router.push(withBusiness(`/app/domain?d=${encodeURIComponent(r.dominio)}`, profileId));
        router.refresh();
        return;
      }
      switch (r.codigo) {
        case "saldo":
          setNotice({ tom: "erro", texto: fill(t.erroSaldo, { balance: r.saldo, cost: r.custo }), saldo: true });
          break;
        case "sem_acesso":
          setNotice({ tom: "erro", texto: t.erroSemAcesso });
          break;
        case "sem_assinatura":
          setNotice({ tom: "erro", texto: t.noSubscriptionError });
          break;
        case "dominio":
          setNotice({ tom: "erro", texto: t.domainError });
          break;
        case "invalido":
          setNotice({ tom: "erro", texto: t.erroInvalido });
          break;
        default:
          setNotice({ tom: "erro", texto: t.erroApi });
      }
    });
  }

  return (
    <form className="dom-form" onSubmit={analyze}>
      <div className="dom-fields">
        <label className="oml-lb">
          {t.domainLabel}
          <input
            className="oml-in"
            name="dominio"
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            placeholder="example.com"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            required
            maxLength={300}
          />
        </label>
        <label className="oml-lb">
          {t.countryLabel}
          <select className="oml-in" name="pais" value={country} onChange={(e) => setCountry(e.target.value)}>
            {t.countries.map((p) => (
              <option key={p.valor} value={p.valor}>
                {p.rotulo}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="dom-submit">
        <button type="submit" className="oml-btn" disabled={pending || !configured} aria-busy={pending}>
          {pending ? t.analyzing : t.botao}
        </button>
        <WhenBilling uses="data">
          <p className="oml-s">
            {t.custo} · {t.saldo}
          </p>
        </WhenBilling>
      </div>
      {notice ? (
        <p className="oml-notice" data-tone={notice.tom === "ok" ? "ok" : "bad"} role="status">
          {notice.texto}{" "}
          {notice.saldo ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </form>
  );
}
