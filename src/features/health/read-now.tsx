"use client";

import Link from "@/ui/app/link";
import { useRef, useState, useTransition } from "react";

import { WhenBilling } from "@/features/credits/when-billing";
import { readHealthAction } from "@/features/health/actions";
import { PURCHASE_PATH } from "@/features/credits/purchase-path";

export type ReadTexts = {
  botao: string;
  custo: string;
  saldo: string;
  lendo: string;
  topUp: string;
  feito: string;
  repetido: string;
  erroSaldo: string;
  erroSemAcesso: string;
  erroApi: string;
  erroNaoAchou: string;
  erroOutro: string;
  erroInvalido: string;
  erroSemPerfil: string;
};

function fill(text: string, values: Record<string, number>): string {
  return text.replace(/\{(\w+)\}/g, (integer, key: string) => (key in values ? String(values[key]) : integer));
}

function newKey(): string {
  return `l${crypto.randomUUID().replace(/-/g, "")}`;
}

export function ReadNow({ profileId, t, destaque }: { profileId: string; t: ReadTexts; destaque: boolean }) {
  const [pending, begin] = useTransition();
  const [notice, setNotice] = useState<{ tom: "ok" | "erro"; texto: string; saldo?: boolean } | null>(null);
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
        setNotice({ tom: "erro", texto: t.erroApi });
        return;
      }
      key.current = null;
      if (r.ok) {
        setNotice({ tom: "ok", texto: fill(r.repetida ? t.repetido : t.feito, { rating: r.nota }) });
        return;
      }
      switch (r.codigo) {
        case "saldo":
          setNotice({ tom: "erro", texto: fill(t.erroSaldo, { balance: r.saldo }), saldo: true });
          break;
        case "sem_acesso":
          setNotice({ tom: "erro", texto: t.erroSemAcesso });
          break;
        case "nao_achou":
          setNotice({ tom: "erro", texto: t.erroNaoAchou });
          break;
        case "outro_perfil":
          setNotice({ tom: "erro", texto: t.erroOutro });
          break;
        case "sem_perfil":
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
    <div className="health-read" data-health="read">
      <div className="health-read-line">
        <button type="button" className={destaque ? "oml-btn" : "oml-btn2"} onClick={read} disabled={pending} aria-busy={pending}>
          {pending ? t.lendo : t.botao}
        </button>
        <WhenBilling uses="data">
          <p className="health-read-cost">
            {t.custo} · {t.saldo}
          </p>
        </WhenBilling>
      </div>
      {notice ? (
        <p className={notice.tom === "ok" ? "health-read-notice oml-ok" : "health-read-notice oml-bad"} role="status">
          {notice.texto}{" "}
          {notice.saldo ? (
            <Link href={PURCHASE_PATH}>
              {t.topUp}
            </Link>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}
