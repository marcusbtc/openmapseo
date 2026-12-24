"use client";

import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";

import { PURCHASE_PATH } from "@/features/billing/purchase";
import { WhenBilling } from "@/features/billing/when-billing";
import { runGridAction, type GridActionResult } from "@/features/grid/actions";
import { CENTER_REACH_KM } from "@/features/grid/grid-center";
import Link from "@/ui/app/link";

type Refusal = Exclude<Extract<GridActionResult, { ok: false }>["codigo"], "saldo">;

const REFUSALS = {
  sem_acesso: "errNoAccess",
  nao_achou: "errNotFound",
  outro_perfil: "errOtherProfile",
  sem_local: "errNoLocation",
  invalido: "errInvalid",
  sem_perfil: "errNoProfile",
  em_andamento: "errBusy",
  sem_permissao: "errNoPermission",
  center_too_far: "errCenterFar",
} as const satisfies Partial<Record<Refusal, string>>;

export type FirstReadingProps = { businessId: string; keyword: string; size: number; spacingKm: number; credits: number; balance: number; mustAddCredits: boolean };

export function FirstReading({ businessId, keyword: suggested, size, spacingKm, credits, balance, mustAddCredits }: FirstReadingProps) {
  const t = useTranslations("app.dashboard");
  const grid = useTranslations("app.grid");
  const router = useRouter();
  const [keyword, setKeyword] = useState(suggested);
  const [problem, setProblem] = useState<string | null>(null);
  const [reading, begin] = useTransition();
  const key = useRef<string | null>(null);

  function read(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    const used = (key.current ??= `g${crypto.randomUUID().replaceAll("-", "")}`);
    begin(async () => {
      const result = await runGridAction({ profileId: businessId, palavra: keyword, tamanho: size, spacingKm, chave: used }).catch(() => null);
      if (!result) {
        setProblem(grid("errDropped"));
        return;
      }
      key.current = null;
      if (result.ok) {
        router.refresh();
        return;
      }
      if (result.codigo === "saldo") setProblem(grid("errBalance", { balance: result.saldo, requested: result.pedido }));
      else setProblem(grid(result.codigo in REFUSALS ? REFUSALS[result.codigo as keyof typeof REFUSALS] : "errApi", { km: CENTER_REACH_KM }));
    });
  }

  return (
    <form className="db-first" onSubmit={read} aria-busy={reading}>
      <label className="db-first-keyword">
        <span className="db-quiet">{t("searchLabel")}</span>
        <span className="db-box">
          <input className="oml-in oml-in-navy" value={keyword} onChange={(event) => setKeyword(event.target.value)} maxLength={80} autoComplete="off" required disabled={reading} />
          <Pencil size={15} strokeWidth={1.75} aria-hidden="true" />
        </span>
      </label>
      <div className="db-panel-end">
        {problem ? (
          <p className="db-problem" role="alert">
            {problem}
          </p>
        ) : null}
        {mustAddCredits ? (
          <Link className="oml-btn" href={PURCHASE_PATH}>
            {grid("addCredits")}
          </Link>
        ) : (
          <button className="oml-btn" type="submit" disabled={reading}>
            {reading ? t("firstReading") : t("firstAction")}
          </button>
        )}
        <WhenBilling>
          <p className="db-quiet db-price">{t("firstPrice", { credits, balance })}</p>
        </WhenBilling>
      </div>
    </form>
  );
}
