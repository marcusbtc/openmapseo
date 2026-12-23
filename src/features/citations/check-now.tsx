"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/billing/when-billing";
import { verifyCitationsAction } from "@/features/citations/actions";
import { PURCHASE_PATH } from "@/features/billing/purchase";

export type VerifyTexts = {
  botao: string;
  custo: string;
  saldo: string;
  ultima: string | null;
  checking: string;
  topUp: string;
  feito: string;
  repetido: string;
  erroSaldo: string;
  erroSemAcesso: string;
  erroApi: string;
  erroInvalido: string;
  erroSemPerfil: string;
};

function fill(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (integer, key: string) => (key in values ? String(values[key]) : integer));
}

export function VerifyNow({ profileId, t }: { profileId: string; t: VerifyTexts }) {
  const router = useRouter();
  const [pending, begin] = useTransition();
  const [notice, setNotice] = useState<{ tom: "ok" | "erro"; texto: string; saldo?: boolean } | null>(null);
  const key = useRef<string | null>(null);

  function verify() {
    key.current ??= `c${crypto.randomUUID().replace(/-/g, "")}`;
    const used = key.current;
    setNotice(null);
    begin(async () => {
      let r: Awaited<ReturnType<typeof verifyCitationsAction>>;
      try {
        r = await verifyCitationsAction(profileId, used);
      } catch {
        setNotice({ tom: "erro", texto: t.erroApi });
        return;
      }
      key.current = null;
      if (r.ok) {
        setNotice({ tom: "ok", texto: r.repetida ? t.repetido : fill(t.feito, { found: r.achadas, mismatched: r.divergentes }) });
        router.refresh();
        return;
      }
      switch (r.codigo) {
        case "saldo":
          setNotice({ tom: "erro", texto: fill(t.erroSaldo, { balance: r.saldo }), saldo: true });
          break;
        case "sem_acesso":
          setNotice({ tom: "erro", texto: t.erroSemAcesso });
          break;
        case "sem_perfil":
        case "sem_nap":
          setNotice({ tom: "erro", texto: t.erroSemPerfil });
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
    <div className="cit-verify">
      <div className="cit-verify-line">
        <button type="button" className="oml-btn" onClick={verify} disabled={pending} aria-busy={pending}>
          {pending ? t.checking : t.botao}
        </button>
        <p className="oml-s">
          <WhenBilling>
            {t.custo} · {t.saldo}
            {t.ultima ? " · " : null}
          </WhenBilling>
          {t.ultima}
        </p>
      </div>
      {notice ? (
        <p className="oml-notice" data-tone={notice.tom === "ok" ? "ok" : "bad"} role="status">
          {notice.texto}{" "}
          {notice.saldo ? <Link href={PURCHASE_PATH}>{t.topUp}</Link> : null}
        </p>
      ) : null}
    </div>
  );
}
